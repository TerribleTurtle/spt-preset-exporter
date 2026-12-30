import { getBundledItemCount } from './core/itemNames';

export function App() {
  return (
    <main className="min-h-screen bg-neutral-950 p-6 text-neutral-100">
      <h1 className="text-xl font-semibold">SPT Preset Exporter</h1>
      <p className="mt-2 text-sm text-neutral-400">
        100% browser-local converter ({getBundledItemCount()} offline item names bundled).
      </p>
    </main>
  );
}
