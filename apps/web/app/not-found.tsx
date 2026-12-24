import Link from "next/link";

// Round 11: our own 404, so the framework's default page (which has a dark variant) never ships. Light only.
export default function NotFound() {
  return (
    <main className="metrics">
      <h1 className="t-title">This page isn&apos;t here</h1>
      <p className="t-label ink2">The link may be old. Your food is one tap away.</p>
      <div className="actionbar">
        <Link href="/" className="btn btn--solid">
          Back to the app
        </Link>
      </div>
    </main>
  );
}
