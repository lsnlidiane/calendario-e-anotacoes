#!/bin/bash
# Confere a ligação num celular virtual: bloqueado, em uso, atendida e perdida.
O=/tmp/saida; P=br.com.lidesigner.app
shot(){ adb exec-out screencap -p > $O/$1.png; }
st(){ echo "== $1"; adb shell dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity"; adb shell dumpsys activity services $P | grep -E "ServiceRecord" ; adb shell dumpsys notification --noredact | grep -E "pkg=$P" | cut -c1-200; }
{
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell pm grant $P android.permission.POST_NOTIFICATIONS
adb logcat -c
adb shell am start -W -n $P/.MainActivity; sleep 14; shot 1-app
adb shell input keyevent 26; sleep 2
adb shell am broadcast -a $P.TESTE -n $P/.TestReceiver --ei s 12; sleep 18; shot 2-bloqueado; st "bloqueado tocando"
adb shell dumpsys audio | grep -iE "usage=USAGE_ALARM.*state:started" | head -3
adb shell dumpsys alarm | grep -A3 "$P" | head -30
adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -oE '(text|content-desc|bounds)="[^"]+"' | tr '\n' ' '; echo
B=$(adb shell cat /sdcard/u.xml | tr '>' '\n' | grep 'content-desc="Feito"' | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | head -1 | tr -c '0-9' ' ')
set -- $B; [ -n "$4" ] && adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); sleep 6; st "depois do Feito"
adb shell run-as $P cat shared_prefs/agenda.xml
adb shell am force-stop $P >/dev/null; adb shell input keyevent 224; adb shell wm dismiss-keyguard; adb shell input keyevent 3; sleep 2
adb shell run-as $P rm -f shared_prefs/agenda.xml
adb shell am start -n $P/.MainActivity; sleep 3; adb shell input keyevent 3; sleep 1
adb shell am broadcast -a $P.TESTE -n $P/.TestReceiver --ei s 8; sleep 7; for i in a b c d; do sleep 1; shot 3$i-em-uso; done; st "em uso, sem permissão por cima"
adb shell am force-stop $P; adb shell run-as $P rm -f shared_prefs/agenda.xml; adb shell appops set $P SYSTEM_ALERT_WINDOW allow
adb shell am start -n $P/.MainActivity; sleep 3; adb shell am start -a android.settings.SETTINGS; sleep 2
adb shell am broadcast -a $P.TESTE -n $P/.TestReceiver --ei s 8; sleep 12; shot 5-por-cima; st "em uso, por cima"
sleep 58; adb shell cmd statusbar expand-notifications; sleep 2; shot 4-perdida; st "perdida"
adb shell dumpsys alarm | grep -B1 -A6 "tag=.*$P" | head -40
echo "== erros"; adb logcat -d | grep -E "AndroidRuntime|FATAL|ForegroundService" | tail -40
} > $O/teste.txt 2>&1
true
