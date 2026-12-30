export function App() {
  return (
    <main
      className="flex h-full w-full flex-col items-center justify-center bg-[#121214] text-zinc-100"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
      }}
    >
      <div className="flex flex-col items-center gap-3 px-6 text-center">
        <img
          src="/icon.svg"
          alt="NoteFlip"
          className="h-16 w-16 rounded-2xl shadow-lg"
          draggable={false}
        />
        <h1 className="text-2xl font-semibold tracking-tight">NoteFlip</h1>
        <p className="max-w-sm text-sm text-zinc-400">
          Pre-Alpha · Base PWA local inicializada.
        </p>
      </div>
    </main>
  );
}

export default App;
