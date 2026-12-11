export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando">
      <div className="h-11 animate-pulse rounded-xl bg-track" />
      <div className="h-80 animate-pulse rounded-md bg-surface" />
      <div className="h-44 animate-pulse rounded-[18px] bg-surface" />
    </div>
  );
}
