// Pomoc i Dostęp Zdalny by Paker – pomocnik wejścia dla Windows.
// Czyta polecenia ze standardowego wejścia (po jednym w linii) i wykonuje je przez SendInput:
//   M x y         – kursor w punkt (piksele fizyczne ekranu wirtualnego)
//   D l|r|m       – wciśnij przycisk myszy;  U l|r|m – puść
//   W dy dx       – kółko (120 = jeden ząbek)
//   K vk 1|0 ext  – klawisz wciśnięty / puszczony (ext = klawisz rozszerzony)
//   T base64      – wpisz tekst (UTF-8 w base64)
// Z parametrem --watch wypisuje (co 0,7 s, przy zmianie) tytuły widocznych okien jako „W base64” –
// służy ochronie przed oszustwami (wykrywanie stron i programów finansowych).
// Copyright © 2026 PakerSoft (pakersoft.com) – licencja GPL v3
using System;
using System.Runtime.InteropServices;
using System.Text;

static class PakerInput
{
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)] struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public InputUnion U; }

    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint type);
    [DllImport("user32.dll")] static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);

    static string Titles()
    {
        var sb = new StringBuilder();
        EnumWindows((h, l) =>
        {
            if (!IsWindowVisible(h) || IsIconic(h)) return true;
            int n = GetWindowTextLength(h); if (n <= 0) return true;
            var t = new StringBuilder(n + 1); GetWindowText(h, t, t.Capacity);
            sb.Append(t.ToString().Replace('\n', ' ')).Append('\n');
            return true;
        }, IntPtr.Zero);
        return sb.ToString();
    }

    static int Watch()
    {
        string last = null;
        while (true)
        {
            string t = "";
            try { t = Titles(); } catch { }
            if (t != last)
            {
                last = t;
                try { Console.Out.WriteLine("W " + Convert.ToBase64String(Encoding.UTF8.GetBytes(t))); Console.Out.Flush(); } catch { return 0; }
            }
            System.Threading.Thread.Sleep(700);
        }
    }

    const uint INPUT_MOUSE = 0, INPUT_KEYBOARD = 1;
    const uint KEYEVENTF_EXTENDEDKEY = 1, KEYEVENTF_KEYUP = 2, KEYEVENTF_UNICODE = 4;
    const uint MOUSEEVENTF_WHEEL = 0x800, MOUSEEVENTF_HWHEEL = 0x1000;

    static void Send(INPUT[] a) { if (a.Length > 0) SendInput((uint)a.Length, a, Marshal.SizeOf(typeof(INPUT))); }
    static INPUT Mouse(uint flags, int data) { var i = new INPUT(); i.type = INPUT_MOUSE; i.U.mi.dwFlags = flags; i.U.mi.mouseData = unchecked((uint)data); return i; }
    static INPUT Key(ushort vk, ushort scan, uint flags) { var i = new INPUT(); i.type = INPUT_KEYBOARD; i.U.ki.wVk = vk; i.U.ki.wScan = scan; i.U.ki.dwFlags = flags; return i; }

    static uint Btn(string b, bool down)
    {
        switch (b) { case "r": return down ? 0x8u : 0x10u; case "m": return down ? 0x20u : 0x40u; default: return down ? 0x2u : 0x4u; }
    }

    static void Type(string s)
    {
        var list = new System.Collections.Generic.List<INPUT>();
        foreach (char ch in s)
        {
            if (ch == '\r') continue;
            if (ch == '\n') { list.Add(Key(0x0D, 0, 0)); list.Add(Key(0x0D, 0, KEYEVENTF_KEYUP)); continue; }
            list.Add(Key(0, ch, KEYEVENTF_UNICODE)); list.Add(Key(0, ch, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP));
        }
        Send(list.ToArray());
    }

    static int Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "--watch") return Watch();
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { try { SetProcessDPIAware(); } catch { } }
        Console.InputEncoding = Encoding.UTF8;
        string line;
        while ((line = Console.In.ReadLine()) != null)
        {
            try
            {
                var p = line.Split(' ');
                switch (p[0])
                {
                    case "M": SetCursorPos(int.Parse(p[1]), int.Parse(p[2])); break;
                    case "D": Send(new[] { Mouse(Btn(p[1], true), 0) }); break;
                    case "U": Send(new[] { Mouse(Btn(p[1], false), 0) }); break;
                    case "W":
                        int dy = int.Parse(p[1]), dx = p.Length > 2 ? int.Parse(p[2]) : 0;
                        if (dy != 0) Send(new[] { Mouse(MOUSEEVENTF_WHEEL, dy) });
                        if (dx != 0) Send(new[] { Mouse(MOUSEEVENTF_HWHEEL, dx) });
                        break;
                    case "K":
                        ushort vk = ushort.Parse(p[1]);
                        uint f = (p[2] == "1" ? 0u : KEYEVENTF_KEYUP) | (p.Length > 3 && p[3] == "1" ? KEYEVENTF_EXTENDEDKEY : 0u);
                        Send(new[] { Key(vk, (ushort)MapVirtualKey(vk, 0), f) });
                        break;
                    case "T": Type(Encoding.UTF8.GetString(Convert.FromBase64String(p[1]))); break;
                }
            }
            catch { /* błędna linia – pomijamy */ }
        }
        return 0;
    }
}
