export function PageHeader({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return (
    <header className="topbar">
      <div className="page-title"><h1>{title}</h1><p>{subtitle}</p></div>
      {action && <div className="top-actions">{action}</div>}
    </header>
  );
}
