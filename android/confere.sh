#!/bin/bash
# Instala o arquivo assinado, abre, e faz o "Testar ligação" pelo próprio app.
O=/tmp/saida; P=br.com.lidesigner.app; shot(){ adb exec-out screencap -p > $O/$1.png; }
tap(){ adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; set -- "$1" $(adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -E "(text|content-desc)=\"$1\"" | grep -oE 'bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | head -1 | tr -c '0-9' ' '); echo "toque $*"; [ -n "$5" ] && adb shell input tap $((($2+$4)/2)) $((($3+$5)/2)); }
{
adb install -r baixar/lidesigner.apk; adb shell am start -W -n $P/.MainActivity; sleep 15; tap Entrar; sleep 3; shot c1-painel
tap "Liberar permissões"; sleep 3; shot c2-permissao; tap Allow; sleep 4; shot c3-depois
adb shell am start -n $P/.MainActivity; sleep 2; adb shell appops set $P SYSTEM_ALERT_WINDOW allow; adb shell dumpsys deviceidle whitelist +$P; adb shell input keyevent 3; adb shell am start -n $P/.MainActivity; sleep 3; shot c4-liberado
tap "Testar ligação"; sleep 1; adb shell input keyevent 26; sleep 14; shot c5-ligacao; adb shell dumpsys activity activities | grep -m1 topResumed
tap Feito; sleep 3; shot c6-fim
adb shell am start -a android.intent.action.VIEW -d "lidesigner://entrar?code=abcdef1234567890"; sleep 6; shot c7-volta-login
# câmera da aba Livros
adb shell svc power stayon true; adb shell input keyevent 224; adb shell wm dismiss-keyguard; adb shell am force-stop $P; adb shell am start -n $P/.MainActivity; sleep 12; tap Entrar; adb shell am force-stop $P; adb shell am start -n $P/.MainActivity; sleep 12; adb shell input tap 80 190; sleep 3; shot l0-menu; for i in 1 2 3; do tap Livros; sleep 2; done; shot l1-livros; for i in 1 2; do tap "Câmera"; sleep 4; done; shot l2-pede; tap "While using the app"; sleep 8; shot l3-camera
adb shell dumpsys media.camera | grep -E "Client package|Active Camera" | head -4
adb logcat -d | grep -E "FATAL|AndroidRuntime: (java|Caused)" | tail
} > $O/confere.txt 2>&1
true
