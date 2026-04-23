import type { PaperChunkRecord, PaperRecord, ReviewStatus } from "@folia/shared";
import { ensureDatabaseSchema, getPool, toVectorLiteral } from "./db";
import { extractPaperMetadata } from "./paper-metadata";

type PaperRow = {
  id: string;
  source_filename: string;
  storage_path: string;
  artifact_path: string | null;
  title: string | null;
  authors: string | null;
  journal: string | null;
  year: number | null;
  doi: string | null;
  study_type: string | null;
  parse_status: PaperRecord["parseStatus"];
  review_status: ReviewStatus;
  parser_name: string | null;
  parser_job_id: string | null;
  raw_text: string | null;
  preview_text: string | null;
  created_at: string;
  updated_at: string;
  chunk_count?: string | number;
};

function mapPaperRow(row: PaperRow): PaperRecord {
  return {
    id: row.id,
    sourceFilename: row.source_filename,
    storagePath: row.storage_path,
    artifactPath: row.artifact_path,
    title: row.title,
    authors: row.authors,
    journal: row.journal,
    year: row.year,
    doi: row.doi,
    studyType: row.study_type,
    parseStatus: row.parse_status,
    reviewStatus: row.review_status,
    parserName: row.parser_name,
    parserJobId: row.parser_job_id,
    rawText: row.raw_text,
    previewText: row.preview_text,
    chunkCount:
      row.chunk_count === undefined ? undefined : Number.parseInt(String(row.chunk_count), 10),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function fallbackTitleFromSourceFilename(sourceFilename: string) {
  return sourceFilename.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
}

export type UpsertPaperInput = {
  sourceFilename: string;
  storagePath: string;
  parseStatus?: PaperRecord["parseStatus"];
  reviewStatus?: ReviewStatus;
  parserJobId?: string | null;
  title?: string | null;
  authors?: string | null;
  journal?: string | null;
  year?: number | null;
  doi?: string | null;
  studyType?: string | null;
  rawText?: string | null;
  previewText?: string | null;
};

export async function upsertPaper(input: UpsertPaperInput) {
  await ensureDatabaseSchema();
  const pool = getPool();

  const result = await pool.query<PaperRow>(
    `
      insert into papers (
        source_filename,
        storage_path,
        parse_status,
        review_status,
        parser_job_id,
        title,
        authors,
        journal,
        year,
        doi,
        study_type,
        raw_text,
        preview_text,
        updated_at
      )
      values ($1, $2, coalesce($3, 'pending'), coalesce($4, 'pending'), $5, $6, $7, $8, $9, $10, $11, $12, $13, now())
      on conflict (source_filename)
      do update set
        storage_path = excluded.storage_path,
        parse_status = coalesce(excluded.parse_status, papers.parse_status),
        review_status = coalesce(excluded.review_status, papers.review_status),
        parser_job_id = coalesce(excluded.parser_job_id, papers.parser_job_id),
        title = coalesce(excluded.title, papers.title),
        authors = coalesce(excluded.authors, papers.authors),
        journal = coalesce(excluded.journal, papers.journal),
        year = coalesce(excluded.year, papers.year),
        doi = coalesce(excluded.doi, papers.doi),
        study_type = coalesce(excluded.study_type, papers.study_type),
        raw_text = coalesce(excluded.raw_text, papers.raw_text),
        preview_text = coalesce(excluded.preview_text, papers.preview_text),
        updated_at = now()
      returning *
    `,
    [
      input.sourceFilename,
      input.storagePath,
      input.parseStatus ?? null,
      input.reviewStatus ?? null,
      input.parserJobId ?? null,
      input.title ?? null,
      input.authors ?? null,
      input.journal ?? null,
      input.year ?? null,
      input.doi ?? null,
      input.studyType ?? null,
      input.rawText ?? null,
      input.previewText ?? null,
    ],
  );

  return mapPaperRow(result.rows[0]);
}

export async function recordIngestionRun(
  paperId: string,
  stage: string,
  status: "started" | "completed" | "failed",
  message: string,
) {
  await ensureDatabaseSchema();
  const pool = getPool();

  await pool.query(
    `
      insert into ingestion_runs (paper_id, stage, status, message)
      values ($1, $2, $3, $4)
    `,
    [paperId, stage, status, message],
  );
}

export async function replacePaperChunks(
  paperId: string,
  chunks: Array<PaperChunkRecord & { embedding: number[] | null }>,
) {
  await ensureDatabaseSchema();
  const pool = getPool();

  await pool.query("delete from paper_chunks where paper_id = $1", [paperId]);

  for (const chunk of chunks) {
    await pool.query(
      `
        insert into paper_chunks (
          paper_id,
          chunk_index,
          section,
          page_number,
          content,
          token_count,
          metadata,
          embedding
        )
        values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::vector)
      `,
      [
        paperId,
        chunk.chunkIndex,
        chunk.section,
        chunk.pageNumber,
        chunk.content,
        chunk.tokenCount,
        JSON.stringify(chunk.metadata),
        chunk.embedding ? toVectorLiteral(chunk.embedding) : null,
      ],
    );
  }
}

export async function listPapers() {
  await ensureDatabaseSchema();
  const pool = getPool();

  const result = await pool.query<PaperRow>(`
    select
      p.*,
      count(pc.id) as chunk_count
    from papers p
    left join paper_chunks pc on pc.paper_id = p.id
    group by p.id
    order by p.updated_at desc
  `);

  return result.rows.map(mapPaperRow);
}

export async function getPaperById(paperId: string) {
  await ensureDatabaseSchema();
  const pool = getPool();

  const paperResult = await pool.query<PaperRow>(
    `
      select
        p.*,
        count(pc.id) as chunk_count
      from papers p
      left join paper_chunks pc on pc.paper_id = p.id
      where p.id = $1
      group by p.id
    `,
    [paperId],
  );

  if (!paperResult.rows.length) {
    return null;
  }

  const chunkResult = await pool.query<{
    id: string;
    paper_id: string;
    chunk_index: number;
    section: string | null;
    page_number: number | null;
    content: string;
    token_count: number | null;
    metadata: Record<string, unknown>;
    created_at: string;
  }>(
    `
      select
        id,
        paper_id,
        chunk_index,
        section,
        page_number,
        content,
        token_count,
        metadata,
        created_at
      from paper_chunks
      where paper_id = $1
      order by chunk_index asc
    `,
    [paperId],
  );

  return {
    paper: mapPaperRow(paperResult.rows[0]),
    chunks: chunkResult.rows.map((row) => ({
      id: row.id,
      paperId: row.paper_id,
      chunkIndex: row.chunk_index,
      section: row.section,
      pageNumber: row.page_number,
      content: row.content,
      tokenCount: row.token_count,
      metadata: row.metadata,
      createdAt: row.created_at,
    })),
  };
}

export async function updatePaperTitle(paperId: string, title: string | null) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const normalized = title?.trim() ? title.trim() : null;

  const result = await pool.query<PaperRow>(
    `
      update papers
      set title = $2, updated_at = now()
      where id = $1
      returning *
    `,
    [paperId, normalized],
  );

  if (!result.rows.length) {
    throw new Error(`Paper not found: ${paperId}`);
  }

  return mapPaperRow(result.rows[0]);
}

export async function updatePaperReviewStatus(paperId: string, reviewStatus: ReviewStatus) {
  await ensureDatabaseSchema();
  const pool = getPool();

  const result = await pool.query<PaperRow>(
    `
      update papers
      set review_status = $2, updated_at = now()
      where id = $1
      returning *
    `,
    [paperId, reviewStatus],
  );

  if (!result.rows.length) {
    throw new Error(`Paper not found: ${paperId}`);
  }

  return mapPaperRow(result.rows[0]);
}

export async function refreshStoredPaperMetadata(paperId?: string) {
  await ensureDatabaseSchema();
  const pool = getPool();

  const result = await pool.query<PaperRow>(
    `
      select *
      from papers
      where raw_text is not null
        and ($1::uuid is null or id = $1::uuid)
      order by updated_at desc
    `,
    [paperId ?? null],
  );

  const refreshed: PaperRecord[] = [];

  for (const row of result.rows) {
    const metadata = extractPaperMetadata(row.raw_text ?? "", {
      sourceFilename: row.source_filename,
    });
    const updateResult = await pool.query<PaperRow>(
      `
        update papers
        set
          title = $2,
          authors = $3,
          journal = $4,
          year = $5,
          doi = $6,
          study_type = $7,
          updated_at = now()
        where id = $1
        returning *
      `,
      [
        row.id,
        metadata.title ?? fallbackTitleFromSourceFilename(row.source_filename),
        metadata.authors,
        metadata.journal,
        metadata.year,
        metadata.doi ?? row.doi,
        metadata.studyType ?? row.study_type,
      ],
    );

    refreshed.push(mapPaperRow(updateResult.rows[0]));
  }

  return refreshed;
}

export async function retrieveApprovedChunks(questionEmbedding: number[], limit = 6) {
  await ensureDatabaseSchema();
  const pool = getPool();

  const result = await pool.query<{
    id: string;
    paper_id: string;
    chunk_index: number;
    section: string | null;
    page_number: number | null;
    content: string;
    metadata: Record<string, unknown>;
    title: string | null;
    doi: string | null;
    distance: string | number;
  }>(
    `
      select
        pc.id,
        pc.paper_id,
        pc.chunk_index,
        pc.section,
        pc.page_number,
        pc.content,
        pc.metadata,
        p.title,
        p.doi,
        pc.embedding <=> $1::vector as distance
      from paper_chunks pc
      join papers p on p.id = pc.paper_id
      where p.review_status = 'approved'
        and p.parse_status = 'parsed'
        and pc.embedding is not null
      order by pc.embedding <=> $1::vector
      limit $2
    `,
    [toVectorLiteral(questionEmbedding), limit],
  );

  return result.rows.map((row) => ({
    id: row.id,
    paperId: row.paper_id,
    chunkIndex: row.chunk_index,
    section: row.section,
    pageNumber: row.page_number,
    content: row.content,
    metadata: row.metadata,
    title: row.title,
    doi: row.doi,
    distance: Number(row.distance),
  }));
}
