#!/bin/bash
# usage: run.sh <name> ; env LAB_TRAY
N=$1; A=/tmp/lab/PolyLab.app; rm -f /tmp/lab-app.log; mkdir -p out
ls2() { echo "--- $1 $(date -u +%T)"; lsappinfo list | grep -B1 -A9 'app.polykit.lab' | cut -c1-220; ps -axo pid,ppid,command | grep 'PolyLab.app' | grep -v grep | cut -c1-170; }
dock() { osascript -e 'tell application "System Events" to tell process "Dock" to get {name, description, value of attribute "AXStatusLabel"} of UI elements of list 1' 2>&1 | cut -c1-900; osascript -e 'tell application "System Events" to tell process "Dock" to get value of attribute "AXIsApplicationRunning" of UI elements of list 1' 2>&1 | cut -c1-400; }
shot() { screencapture -x out/$N-$1.png; }
menu() { osascript <<X 2>&1
tell application "System Events" to tell process "Dock"
  set e to first UI element of list 1 whose name is "PolyLab"
  perform action "AXShowMenu" of e
  delay 1.5
  set r to name of menu items of menu 1 of e
  do shell script "screencapture -x $PWD/out/$N-menu$1.png"
  if "$2" is "" then
    key code 53
  else
    click menu item "$2" of menu 1 of e
  end if
  return r
end tell
X
}
/usr/bin/log stream --info --style compact --predicate '(subsystem == "com.apple.dock" AND category == "tile") OR (subsystem == "com.apple.launchservices" AND category == "quitsupport") OR (process == "launchservicesd" AND eventMessage CONTAINS "PolyLab") OR (process == "usernoted" AND eventMessage CONTAINS "polykit.lab")' > out/$N-log.txt & L=$!
sleep 1
open -a $A --env LAB_TRAY=$LAB_TRAY; sleep 6; ls2 open; dock; shot 1open
osascript -l JavaScript -e "ObjC.import('AppKit'); \$.NSRunningApplication.runningApplicationsWithBundleIdentifier('app.polykit.lab').js[0].terminate"; 
for i in 1 2 3 4 5 6 7 8; do shot 2quit$i; done
sleep 4; ls2 quit; dock; shot 3quit; menu A
sleep ${LAB_WAIT:-5}; ls2 later; dock
echo "== click the Dock tile"; osascript -e 'tell application "System Events" to tell process "Dock" to click (first UI element of list 1 whose name is "PolyLab")' 2>&1 | cut -c1-200
sleep 4; ls2 reopened; dock; shot 4reopened
osascript -l JavaScript -e "ObjC.import('AppKit'); \$.NSRunningApplication.runningApplicationsWithBundleIdentifier('app.polykit.lab').js[0].terminate"; sleep 6; ls2 quit-again; dock; shot 5quit
echo "== stop"; menu B "Stop Running in Background"; sleep 8; ls2 stopped; dock; shot 6stopped
kill $L; echo "== app log"; cat /tmp/lab-app.log; echo "== system log"; cut -c1-330 out/$N-log.txt | tail -120
pkill -f PolyLab.app; sleep 2
