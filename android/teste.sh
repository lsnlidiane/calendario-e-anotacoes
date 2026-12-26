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
# conversa de verdade com a página: informação, teste de ligação e volta do login
adb shell am force-stop $P; adb shell run-as $P rm -f shared_prefs/agenda.xml; adb shell am start -W -n $P/.MainActivity; sleep 12
adb forward tcp:9333 localabstract:webview_devtools_remote_$(adb shell pidof $P | tr -d '\r')
js(){ node --experimental-websocket android/pagina.mjs "$1" 2>&1 | grep -v Warning; }
js "JSON.stringify({classe:document.documentElement.className,info:LiNativo.info,ver:navigator.userAgent.slice(-20)})"
js "document.querySelector('#cloud-btn').click(),1"; sleep 4; js "(e=>e&&JSON.stringify([e.getBoundingClientRect().height,e.innerText.slice(0,400)]))(document.getElementById('cloud-panel'))"; shot 6-painel
js "document.querySelector('[data-push-action=ligar]').click(),1"; adb shell input keyevent 26; sleep 13; shot 7-teste-bloqueado
adb shell input keyevent 26; adb shell input keyevent 224; adb shell wm dismiss-keyguard; sleep 1
js "exportJson(),1"; sleep 2; adb shell ls -la /sdcard/Download
adb shell am start -a android.intent.action.VIEW -d "lidesigner://entrar?code=abcdef1234567890"; sleep 7; shot 8-volta-login; js "location.search+' '+document.title"
js "CloudAPI.signInWithGoogle(false).catch(e=>String(e)),1"; sleep 5; adb shell dumpsys activity activities | grep -m1 topResumed; shot 9-google
adb shell am force-stop $P; adb shell input keyevent 3; adb shell am start -n $P/.MainActivity; sleep 2; adb shell input keyevent 3; adb shell am broadcast -a $P.TESTE -n $P/.TestReceiver --ei s 3; sleep 6
sleep 58; adb shell cmd statusbar expand-notifications; sleep 2; shot 4-perdida; st "perdida"
adb shell dumpsys alarm | grep -B1 -A6 "tag=.*$P" | head -40
# evento: liga, "Adiar 10 min" remarca só a ligação, "Entendi" encerra
adb shell am force-stop $P; adb shell run-as $P rm -f shared_prefs/agenda.xml; adb shell cmd statusbar collapse; adb shell am start -n $P/.MainActivity; sleep 3; adb shell input keyevent 3
adb shell am broadcast -a $P.TESTE -n $P/.TestReceiver --ez evento true --ei s 1; sleep 63; shot 10-evento; st "evento tocando"
toca(){ adb shell uiautomator dump /sdcard/u.xml >/dev/null; B=$(adb shell cat /sdcard/u.xml | tr '>' '\n' | grep "content-desc=\"$1\"" | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | head -1 | tr -c '0-9' ' '); set -- $B; [ -n "$4" ] && adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)) || echo "botão não achado"; sleep 3; }
toca "Adiar 10 min"; echo "-- depois de adiar"; adb shell run-as $P cat shared_prefs/agenda.xml | grep -oE 'name="(seen|pend|call)">[^<]*'; adb shell dumpsys alarm | grep -A4 "$P.TOCAR" | grep -E "whenElapsed|origWhen|RTC" | head -4
adb logcat -d -s LiTeste | cut -c1-900 | tail -3
echo "== erros"; adb logcat -d | grep -E "AndroidRuntime|FATAL|ForegroundService" | tail -40
} > $O/teste.txt 2>&1
true
