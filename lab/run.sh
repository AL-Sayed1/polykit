#!/bin/bash
N=$1; A=/Applications/PolyLab.app; rm -f /tmp/lab-app.log; mkdir -p out
rec() { echo "--- $1 $(date -u +%T)"; lsappinfo list | grep -A9 '"PolyLab"' | grep '"PolyLab"\|pid =\|coalition' | cut -c1-240; ps -axo pid,ppid,command | grep 'PolyLab.app' | grep -v grep | cut -c1-110; }
shot() { screencapture -x out/s.png && sips -s format jpeg -s formatOptions 45 --resampleWidth 1100 out/s.png --out out/$N-$1.jpg >/dev/null; }
show() { for f in out/$N-*.jpg; do echo "IMG $(basename $f) $(base64 -i $f | tr -d '\n')"; done; }
quit() { osascript -l JavaScript -e "ObjC.import('AppKit'); \$.NSRunningApplication.runningApplicationsWithBundleIdentifier('app.polykit.lab').js.map(a=>a.activationPolicy==0?a.terminate:0)"; }
menu() { osascript <<X 2>&1
tell application "System Events" to tell process "Dock"
  set e to first UI element of list 1 whose name is "PolyLab"
  perform action "AXShowMenu" of e
  delay 1.5
  set r to name of menu items of menu 1 of e
  do shell script "screencapture -x $PWD/out/m.png; sips -s format jpeg -s formatOptions 45 --resampleWidth 1100 $PWD/out/m.png --out $PWD/out/$N-menu$1.jpg"
  if "$2" is "" then
    key code 53
  else
    click menu item "$2" of menu 1 of e
  end if
  return r
end tell
X
}
click() { osascript -e 'tell application "System Events" to tell process "Dock" to click (first UI element of list 1 whose name is "PolyLab")' 2>&1 | cut -c1-200; }
/usr/bin/log stream --info --style compact --predicate '(subsystem == "com.apple.dock" AND category == "tile") OR (subsystem == "com.apple.launchservices" AND category == "quitsupport") OR (process == "usernoted" AND eventMessage CONTAINS "polykit.lab")' > out/$N-log.txt & L=$!
sleep 1
open -a $A --env LAB_TRAY=$LAB_TRAY; sleep 6; rec open; shot 1open
osascript -e 'tell application "System Events" to tell process "NotificationCenter" to get entire contents of windows' 2>&1 | cut -c1-900
for c in 1 2; do
  echo "===== cycle $c"; quit; sleep 0.3; shot quittingA$c; shot quittingB$c; sleep 6; rec quit$c; menu $c; shot quit$c; sleep 2; click; sleep 0.4; shot reopeningA$c; shot reopeningB$c; sleep 5; rec reopened$c; shot reopened$c
done
quit; sleep 40; rec quit-last; echo "== stop"; menu Stop "Stop Running in Background"; sleep 6; rec stopped; shot stopped
kill $L; echo "== app log"; cat /tmp/lab-app.log; echo "== system log"; cut -c1-300 out/$N-log.txt | tail -90; show
pkill -f PolyLab.app; sleep 2
