// Soft key click for the parts of Chrome an add-on cannot reach: the address bar and the find box.
// It never sees which keys are pressed. Windows only tells it "the text of Chrome's own text box changed".
// It also keeps the theme's selection colour: Windows sometimes goes back to blue by itself while it is running.
// Start it again to turn it off.
using System; using System.Diagnostics; using System.IO; using System.Runtime.InteropServices; using System.Text; using System.Threading; using Microsoft.Win32;

static class SakuraKeys
{
    const double Volume = 0.12;                                   // 0 = silent, 1 = loud; same as VOLUME in newtab/typing.js
    const uint ForegroundChanged = 0x0003, CaretMoved = 0x800B, TextChanged = 0x800E;
    const int Caret = -8;

    delegate void EventProc(IntPtr hook, uint ev, IntPtr window, int obj, int child, uint thread, uint time);
    [StructLayout(LayoutKind.Sequential)] struct Msg { public IntPtr Window; public uint Id; public IntPtr W, L; public uint Time; public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct LastInput { public uint Size, Time; }
    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint from, uint to, IntPtr module, EventProc proc, uint pid, uint thread, uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll")] static extern int GetMessage(out Msg m, IntPtr window, uint from, uint to);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref Msg m);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput info);
    delegate void TimerProc(IntPtr window, uint id, UIntPtr timer, uint time);
    [DllImport("user32.dll")] static extern UIntPtr SetTimer(IntPtr window, UIntPtr id, uint ms, TimerProc proc);
    [DllImport("user32.dll")] static extern uint GetSysColor(int which);
    [DllImport("user32.dll")] static extern bool SetSysColors(int count, int[] which, uint[] colors);
    [DllImport("winmm.dll")] static extern bool PlaySound(IntPtr sound, IntPtr module, uint flags);

    static readonly EventProc onWindow = WindowChanged, onText = TextEvent;   // kept, or .NET would clean them up
    static readonly TimerProc onTimer = delegate { KeepColours(); };
    static readonly Stopwatch clock = Stopwatch.StartNew();
    static IntPtr[] hooks = new IntPtr[0], clicks;
    static uint hooked; static long changed = -1000, played = -1000; static int next; static string log;

    static int Main(string[] args)
    {
        bool first; EventWaitHandle stop = new EventWaitHandle(false, EventResetMode.AutoReset, "SakuraKeysStop", out first);
        if (!first) { stop.Set(); return 0; }                     // already running: turn it off
        ThreadPool.RegisterWaitForSingleObject(stop, delegate { Environment.Exit(0); }, null, -1, true);
        if (args.Length > 1 && args[0] == "--log") log = args[1];   // tests only: one line per click, never a key
        clicks = new IntPtr[6]; Random r = new Random();
        for (int i = 0; i < clicks.Length; i++) clicks[i] = Click(r);
        SetWinEventHook(ForegroundChanged, ForegroundChanged, IntPtr.Zero, onWindow, 0, 0, 0);
        Follow(args.Length == 3 ? new IntPtr(long.Parse(args[2])) : GetForegroundWindow());   // tests may name a window
        KeepColours(); SetTimer(IntPtr.Zero, UIntPtr.Zero, 2000, onTimer);
        Msg m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref m);
        return 0;
    }

    // Puts the saved colours (Control Panel\Colors) back when the live ones differ. Change them there and this follows.
    static void KeepColours()
    {
        string[] names = { "Hilight", "HilightText", "HotTrackingColor" }; int[] which = { 13, 14, 26 };
        try
        {
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Control Panel\Colors"))
                for (int i = 0; i < names.Length; i++)
                {
                    string[] c = ((k == null ? null : k.GetValue(names[i]) as string) ?? "").Split(' ');
                    if (c.Length != 3) continue;
                    uint want = (uint)(byte.Parse(c[0]) | byte.Parse(c[1]) << 8 | byte.Parse(c[2]) << 16);
                    if (GetSysColor(which[i]) != want) SetSysColors(1, new[] { which[i] }, new[] { want });
                }
        }
        catch (Exception) { }                                     // unreadable colours: leave Windows as it is
    }

    static string ClassOf(IntPtr window) { StringBuilder s = new StringBuilder(64); GetClassName(window, s, 64); return s.ToString(); }
    static void WindowChanged(IntPtr h, uint ev, IntPtr window, int obj, int child, uint t, uint time) { Follow(window); }

    // Listens to Chrome only, and to nothing else on the PC.
    static void Follow(IntPtr window)
    {
        if (!ClassOf(window).StartsWith("Chrome_WidgetWin")) return;
        uint pid; GetWindowThreadProcessId(window, out pid);
        if (pid == 0 || pid == hooked) return;
        try { using (Process p = Process.GetProcessById((int)pid)) if (!p.ProcessName.Equals("chrome", StringComparison.OrdinalIgnoreCase)) return; } catch { return; }
        foreach (IntPtr h in hooks) UnhookWinEvent(h);
        hooks = new[] { SetWinEventHook(CaretMoved, CaretMoved, IntPtr.Zero, onText, pid, 0, 0), SetWinEventHook(TextChanged, TextChanged, IntPtr.Zero, onText, pid, 0, 0) };
        hooked = pid;
    }

    // Typing = the text changes and the cursor moves right after. A page that just loads changes the address without the cursor.
    static void TextEvent(IntPtr h, uint ev, IntPtr window, int obj, int child, uint thread, uint time)
    {
        long now = clock.ElapsedMilliseconds;
        if (ev == TextChanged) { if (ClassOf(window) == "Chrome_WidgetWin_1") changed = now; return; }
        if (obj != Caret || now - changed > 25 || now - played < 85 || ClassOf(window) != "Chrome_WidgetWin_1") return;
        LastInput last = new LastInput(); last.Size = 8;
        if (log == null && GetLastInputInfo(ref last) && unchecked((uint)Environment.TickCount - last.Time) > 400) return;
        changed = -1000; played = now; next = (next + 1) % clicks.Length;
        PlaySound(clicks[next], IntPtr.Zero, 0x0001 | 0x0002 | 0x0004);   // in the background, from memory
        if (log != null) File.AppendAllText(log, now + "\n");
    }

    // A short noise tick over a low "thock", as a small WAV in memory.
    static IntPtr Click(Random r)
    {
        const int Rate = 44100; int n = Rate * 70 / 1000; double vary = 0.92 + r.NextDouble() * 0.16, gain = Volume * (0.85 + r.NextDouble() * 0.3);
        double w = 2 * Math.PI * 2200 * vary / Rate, a = Math.Sin(w) / (2 * 0.7), a0 = 1 + a, x1 = 0, x2 = 0, y1 = 0, y2 = 0, phase = 0;
        MemoryStream ms = new MemoryStream(); BinaryWriter o = new BinaryWriter(ms);
        o.Write(Encoding.ASCII.GetBytes("RIFF")); o.Write(36 + n * 2); o.Write(Encoding.ASCII.GetBytes("WAVEfmt ")); o.Write(16); o.Write((short)1); o.Write((short)1);
        o.Write(Rate); o.Write(Rate * 2); o.Write((short)2); o.Write((short)16); o.Write(Encoding.ASCII.GetBytes("data")); o.Write(n * 2);
        for (int i = 0; i < n; i++)
        {
            double t = (double)i / Rate, x = r.NextDouble() * 2 - 1, y = (a * x - a * x2 + 2 * Math.Cos(w) * y1 - (1 - a) * y2) / a0;
            x2 = x1; x1 = x; y2 = y1; y1 = y;
            phase += 2 * Math.PI * 210 * vary * (1 + 0.6 * Math.Exp(-t / 0.012)) / Rate;
            double tick = y * 0.7 * Math.Min(1, t / 0.002) * Math.Exp(-t / 0.0035), thock = Math.Sin(phase) * 0.7 * Math.Min(1, t / 0.003) * Math.Exp(-t / 0.009);
            o.Write((short)(Math.Max(-1, Math.Min(1, (tick + thock) * gain)) * 32767));
        }
        byte[] wav = ms.ToArray(); IntPtr mem = Marshal.AllocHGlobal(wav.Length); Marshal.Copy(wav, 0, mem, wav.Length); return mem;
    }
}
