export default function SkeletonLoader({ lines = 5 }) {
  return (
    <div className="glass-card p-6 space-y-4 animate-pulse" aria-busy="true" aria-label="Loading content">
      <div className="h-6 w-1/3 rounded-lg bg-[#EFE9E3]" />
      <div className="space-y-2.5">
        {Array.from({ length: lines }).map((_, idx) => (
          <div
            key={idx}
            className="h-4 rounded-lg bg-[#EFE9E3]/80"
            style={{ width: `${92 - idx * 8}%` }}
          />
        ))}
      </div>
    </div>
  );
}
