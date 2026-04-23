import type {
  BetaUser,
  ChatMessageRecord,
  ChatSessionRecord,
  GroundedAnswer,
  InsightCard,
  PatientMetric,
  RelaxActivityRecord,
  RelaxPreferenceRecord,
  UserProfileRecord,
} from "@folia/shared";
import { Dashboard } from "@/components/dashboard";
import { getCurrentBetaUser } from "@/lib/auth";
import { getLatestChatSession, listChatMessages } from "@/lib/chat";
import { getUserProfile } from "@/lib/profile";
import { getRelaxOverview } from "@/lib/relax";

export const dynamic = "force-dynamic";

const sampleQuestion = "";
const sampleHistory = "";
const initialAnswer: GroundedAnswer = {
  answer:
    "Ask a research question about symptoms, labs, nutrition, cycles, or lifestyle. Every answer is grounded in approved PCOS papers or it will abstain.",
  confidence: "low",
  abstained: true,
  citations: [],
};
const initialMetrics: PatientMetric[] = [];
const initialCards: InsightCard[] = [];
const initialMessages: ChatMessageRecord[] = [];
const initialUser: BetaUser | null = null;
const initialChatSession: ChatSessionRecord | null = null;
const initialProfile: UserProfileRecord | null = null;
const initialRelaxActivity: RelaxActivityRecord[] = [];
const initialRelaxPreferences: RelaxPreferenceRecord | null = null;

export default async function Home() {
  const user = await getCurrentBetaUser();
  let chatSession = initialChatSession;
  let messages = initialMessages;
  let profile = initialProfile;
  let relaxActivity = initialRelaxActivity;
  let relaxPreferences = initialRelaxPreferences;

  if (user) {
    [chatSession, profile, { recentActivity: relaxActivity, preferences: relaxPreferences }] =
      await Promise.all([getLatestChatSession(user.id), getUserProfile(user.id), getRelaxOverview(user.id)]);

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
        initialProfile={profile}
        initialRelaxActivity={relaxActivity}
        initialRelaxPreferences={relaxPreferences}
        sampleQuestion={sampleQuestion}
        sampleHistory={profile?.medicalHistory ?? sampleHistory}
        initialAnswer={initialAnswer}
        initialMetrics={profile?.derivedMetrics ?? initialMetrics}
        initialCards={profile?.insightCards ?? initialCards}
      />
    </main>
  );
}
