import { ArrowRight } from "lucide-react";
import Link from "next/link";

const STAGES = [
  { title: "Connect", body: "Add Tripboard to Claude once. It works on every Claude plan." },
  { title: "Ask", body: "“Find three good places for dinner on our Lisbon trip and send them as a draft.”" },
  { title: "Apply", body: "The draft waits on your board. Nothing changes until someone on the trip applies it." },
];

/** Tells visitors they can plan from Claude. Each line has to match what a connected app can really do. */
export function LandingClaude({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="lp-claude" aria-labelledby="lp-claude-title">
      <header className="lp-head">
        <p className="eyebrow">Plan it from Claude</p>
        <h2 id="lp-claude-title">Already chatting in Claude? <span>Add to your trip from there.</span></h2>
      </header>
      <ol className="lp-grid">
        {STAGES.map(({ title, body }, index) => (
          <li key={title}><span aria-hidden="true">{index + 1}</span><h3>{title}</h3><p>{body}</p></li>
        ))}
      </ol>
      <p className="lp-claude-start">
        <Link className="button button-large" href={signedIn ? "/account#connected-apps" : "/sign-up"}>{signedIn ? "Connect Claude" : "Start a trip, then connect Claude"} <ArrowRight aria-hidden="true" size={17} /></Link>
      </p>
    </section>
  );
}
