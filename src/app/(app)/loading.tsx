export default function AppSectionLoading() {
  return (
    <div className="max-w-4xl mx-auto px-5 py-8 space-y-6 animate-pulse" aria-busy="true">
      <div className="h-7 w-32 bg-surface-secondary rounded" />
      <div className="h-10 w-full bg-surface-secondary rounded-md" />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div className="aspect-[9/14] bg-surface-secondary rounded-md" />
        <div className="aspect-[9/14] bg-surface-secondary rounded-md" />
        <div className="hidden sm:block aspect-[9/14] bg-surface-secondary rounded-md" />
      </div>
    </div>
  );
}
