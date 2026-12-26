import Link from "next/link";
import { Notice } from "../components/notice.tsx";

export default function NotFound() {
  return (
    <Notice title="This page doesn't exist">
      <p className="mb-6 text-muted">Check the address, or go back to the start page.</p>
      <Link className="button" href="/">
        Go to the start page
      </Link>
    </Notice>
  );
}
