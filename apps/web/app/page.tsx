import type {
  BetaUser,
  ChatMessageRecord,
  ChatSessionRecord,
} from "@folia/shared";
import { Dashboard } from "@/components/dashboard";
import { getCurrentBetaUser } from "@/lib/auth";
import { getLatestChatSession, listChatMessages } from "@/lib/chat";

export const dynamic = "force-dynamic";

const initialMessages: ChatMessageRecord[] = [];
const initialUser: BetaUser | null = null;
const initialChatSession: ChatSessionRecord | null = null;

export default async function Home() {
  const user = await getCurrentBetaUser();
  let chatSession = initialChatSession;
  let messages = initialMessages;

  if (user) {
    chatSession = await getLatestChatSession(user.id);
    if (chatSession) {
      messages = await listChatMessages(chatSession.id);
    }
  }

  return (
    <main className="flex flex-1">
      <Dashboard
        initialUser={user ?? initialUser}
        initialChatSession={chatSession}
        initialMessages={messages}
      />
    </main>
  );
}
