export default function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Cargando">
      <div className="card h-12 animate-pulse" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card h-20 animate-pulse" />
        ))}
      </div>
      <div className="card h-64 animate-pulse" />
    </div>
  );
}
