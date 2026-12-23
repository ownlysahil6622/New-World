// Placeholder. Guillermo replaces this with the chat screen.
import { BUSINESS_NAME, seedStats } from "@newworld/orders";
import { agentMode } from "@newworld/agent";

export const dynamic = "force-dynamic";

export default function Home() {
  const s = seedStats();
  return (
    <main style={{ maxWidth: 420, margin: "0 auto", padding: 24 }}>
      <h1 style={{ fontSize: 20 }}>{BUSINESS_NAME}</h1>
      <p>Scaffold is running. Chat UI comes next.</p>
      <p>
        Seed: {s.restaurants} restaurants, {s.dishes} dishes. Agent mode: {agentMode()}.
      </p>
    </main>
  );
}
