# What build/test-win-background.js does on the Windows desktop, as a person would: PolyKit's window, its icon by the clock
# and pictures of the screen.   powershell -File build/win-desktop.ps1 <what> [<value>]
param([string]$What, [string]$Value = '')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Desk {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, IntPtr e);
  public static void WinKey(byte k) { keybd_event(0x5B, 0, 0, IntPtr.Zero); keybd_event(k, 0, 0, IntPtr.Zero); keybd_event(k, 0, 2, IntPtr.Zero); keybd_event(0x5B, 0, 2, IntPtr.Zero); }
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  public static List<IntPtr> Of(HashSet<uint> pids, string title) {
    var found = new List<IntPtr>();
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); var t = new StringBuilder(200); GetWindowText(h, t, 200); var c = new StringBuilder(200); GetClassName(h, c, 200);
      if (pids.Contains(p) && t.ToString() == title && c.ToString().StartsWith("Chrome_WidgetWin")) found.Add(h); return true; }, IntPtr.Zero);
    return found;
  }
  public static string Shown() { var o = new StringBuilder(); EnumWindows((h, l) => { if (!IsWindowVisible(h)) return true; uint p; GetWindowThreadProcessId(h, out p); var t = new StringBuilder(200); GetWindowText(h, t, 200); var c = new StringBuilder(200); GetClassName(h, c, 200); o.AppendLine(p + " | " + c + " | " + t); return true; }, IntPtr.Zero); return o.ToString(); }
  public static void Click(int x, int y, bool right) { SetCursorPos(x, y); System.Threading.Thread.Sleep(150); mouse_event(right ? 8u : 2u, 0, 0, 0, IntPtr.Zero); mouse_event(right ? 16u : 4u, 0, 0, 0, IntPtr.Zero); }
}
'@
[void][Desk]::SetProcessDPIAware()
$pids = New-Object 'System.Collections.Generic.HashSet[uint32]'
Get-Process PolyKit -ErrorAction SilentlyContinue | ForEach-Object { [void]$pids.Add([uint32]$_.Id) }
$window = [Desk]::Of($pids, 'PolyKit') | Select-Object -First 1
$root = [Windows.Automation.AutomationElement]::RootElement
$all = [Windows.Automation.TreeScope]::Descendants

function Find-Named($from, $pattern) {
  $from.FindAll($all, [Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.Name -like $pattern }
}
function Taskbar { $root.FindFirst([Windows.Automation.TreeScope]::Children, (New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ClassNameProperty, 'Shell_TrayWnd'))) }
function Click-On($el, $right) { $r = $el.Current.BoundingRectangle; [Desk]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2), $right) }
# PolyKit's icon, on the taskbar or under its arrow
function Tray-Icon {
  $own = { param($e) $e.Current.ClassName -like '*Notify*' -or $e.Current.AutomationId -like '*Notify*' -or $e.Current.ClassName -like 'SystemTray*' }
  $icon = Find-Named (Taskbar) '*PolyKit*' | Where-Object { & $own $_ } | Select-Object -First 1
  if ($icon) { return $icon }
  $none = [NullString]::Value
  $over = [Desk]::FindWindow('TopLevelWindowForOverflowXamlIsland', $none)
  if ($over -eq [IntPtr]::Zero -or -not [Desk]::IsWindowVisible($over)) {
    Click-On (Find-Named (Taskbar) 'Show Hidden Icons*' | Select-Object -First 1) $false
    Start-Sleep -Milliseconds 1200
    $over = [Desk]::FindWindow('TopLevelWindowForOverflowXamlIsland', $none)
  }
  if ($over -ne [IntPtr]::Zero) { return Find-Named ([Windows.Automation.AutomationElement]::FromHandle($over)) '*PolyKit*' | Select-Object -First 1 }
}

switch ($What) {
  'visible' { [bool]($window -and [Desk]::IsWindowVisible($window)) }
  'close' { # 'x': Alt+F4 and the title bar's menu; 'taskbar': Close window on the taskbar
    if ($Value -eq 'taskbar') { [Desk]::PostMessage($window, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) } else { [Desk]::PostMessage($window, 0x112, [IntPtr]0xF060, [IntPtr]::Zero) }
  }
  'end-session' { # what Windows sends at sign-out ('0') and an installer's Restart Manager ('1')
    $r = [IntPtr]::Zero
    [void][Desk]::SendMessageTimeout($window, 0x11, [IntPtr]::Zero, [IntPtr][int]$Value, 2, 5000, [ref]$r)
    "agrees: $r"
    [void][Desk]::SendMessageTimeout($window, 0x16, [IntPtr]1, [IntPtr][int]$Value, 2, 5000, [ref]$r)
  }
  'tray' {
    $icon = Tray-Icon
    if (-not $icon) { 'no icon'; Find-Named ([Windows.Automation.AutomationElement]::FromHandle([Desk]::FindWindow('TopLevelWindowForOverflowXamlIsland', [NullString]::Value))) '*' | ForEach-Object { "$($_.Current.ClassName) | $($_.Current.AutomationId) | [$($_.Current.Name)] | $($_.Current.BoundingRectangle)" }; break }
    "icon: $($icon.Current.Name)"
    if ($Value -eq 'open') { Click-On $icon $false }
    if ($Value -eq 'menu' -or $Value -eq 'quit') { Click-On $icon $true; Start-Sleep -Milliseconds 1200 }
    if ($Value -eq 'quit') { [Windows.Forms.SendKeys]::SendWait('{UP}'); Start-Sleep -Milliseconds 300; [Windows.Forms.SendKeys]::SendWait('{ENTER}') }
  }
  'notifications' { [Desk]::WinKey(0x4E); Start-Sleep -Milliseconds 1500 } # the list by the clock, open or shut
  'windows' { [Desk]::Shown() }
  'alert' { # presses the alert with this title, where it pops up or in the list by the clock
    $hit = $null
    foreach ($w in $root.FindAll([Windows.Automation.TreeScope]::Children, [Windows.Automation.Condition]::TrueCondition)) {
      if ($w.Current.ClassName -notlike 'Windows.UI.Core.CoreWindow' -and $w.Current.Name -notlike '*otification*') { continue }
      $hit = Find-Named $w "*$Value*" | Where-Object { $_.Current.BoundingRectangle.Width -gt 0 } | Select-Object -First 1
      if ($hit) { "in: $($w.Current.Name)"; break }
    }
    if ($hit) { Click-On $hit $false; 'pressed' } else { 'not there'; $root.FindAll([Windows.Automation.TreeScope]::Children, [Windows.Automation.Condition]::TrueCondition) | ForEach-Object { "$($_.Current.ClassName) | $($_.Current.Name)" } }
  }
  'press' { # a button in Setup's window
    $button = Find-Named $root $Value | Where-Object { $_.Current.ControlType -eq [Windows.Automation.ControlType]::Button -and -not $_.Current.IsOffscreen -and $_.Current.BoundingRectangle.Width -gt 0 } | Select-Object -First 1
    if ($button) { $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); 'pressed' } else { 'not there' }
  }
  'shot' {
    $b = [Windows.Forms.SystemInformation]::VirtualScreen
    $img = New-Object Drawing.Bitmap $b.Width, $b.Height
    [Drawing.Graphics]::FromImage($img).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
    $img.Save($Value, [Drawing.Imaging.ImageFormat]::Jpeg)
  }
}
