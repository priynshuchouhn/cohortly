import Link from "next/link";
import { ChevronLeft } from "lucide-react";

type Props = { title: string; subtitle?: string; action?: React.ReactNode; /** Where this page sits: shown as a link back above the title. */ back?: { href: string; label: string } };

export function PageHeader({ title, subtitle, action, back }: Props) {
  return (
    <header className="topbar">
      <div className="page-title">
        {back && <Link className="back-link" href={back.href}><ChevronLeft aria-hidden="true" />{back.label}</Link>}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action && <div className="top-actions">{action}</div>}
    </header>
  );
}
