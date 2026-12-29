import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View, StyleSheet, AppState } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as N from 'expo-notifications';
import { windows, missed, key, addDays } from './logic';
import { DUAS } from './duas';

N.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

let queue = Promise.resolve(); // one reschedule at a time, so no duplicates
const schedule = s => (queue = queue.then(async () => {
  await N.setNotificationChannelAsync('namaz', { name: 'Prayer reminders', importance: N.AndroidImportance.HIGH });
  if (!(await N.requestPermissionsAsync()).granted) return;
  await N.cancelAllScheduledNotificationsAsync();
  for (let i = -1; i < 7; i++) {
    const d = addDays(new Date(), i);
    for (const w of windows(d, s)) {
      const date = new Date(w.end - s.before * 60000);
      if (date <= new Date() || s.log[key(d)]?.[w.name]) continue;
      await N.scheduleNotificationAsync({ content: { title: `${w.name} ends in ${s.before} minutes`, body: 'Pray now if you have not yet.' }, trigger: { type: N.SchedulableTriggerInputTypes.DATE, date, channelId: 'namaz' } });
    }
  }
}).catch(console.warn));

const time = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function App() {
  const [s, setS] = useState(null);
  const [tab, setTab] = useState('Today');
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    (async () => {
      const saved = await AsyncStorage.getItem('namaz');
      let v = saved ? JSON.parse(saved) : { since: Date.now(), log: {}, hanafi: true, before: 20, lat: 24.8607, lng: 67.0011, located: false };
      try {
        if ((await Location.requestForegroundPermissionsAsync()).granted) {
          const { coords } = await Location.getCurrentPositionAsync({});
          v = { ...v, lat: coords.latitude, lng: coords.longitude, located: true };
        }
      } catch {}
      setS(v);
    })();
    const tick = setInterval(() => setNow(new Date()), 30000);
    const sub = AppState.addEventListener('change', a => a === 'active' && setNow(new Date()));
    return () => { clearInterval(tick); sub.remove(); };
  }, []);

  useEffect(() => {
    if (!s) return;
    AsyncStorage.setItem('namaz', JSON.stringify(s));
    schedule(s);
  }, [s, key(now)]);

  if (!s) return <View style={st.page} />;
  const base = now < windows(now, s)[0].start ? addDays(now, -1) : now; // Isha runs past midnight
  const day = addDays(base, offset), count = missed(s, now);
  const toggle = n => setS({ ...s, log: { ...s.log, [key(day)]: { ...s.log[key(day)], [n]: !s.log[key(day)]?.[n] } } });
  const Chip = ({ label, on, onPress }) => <Pressable onPress={onPress} style={[st.chip, on && st.on]}><Text style={[st.text, on && st.onText]}>{label}</Text></Pressable>;

  return (
    <SafeAreaProvider><SafeAreaView style={st.page}>
      <View style={st.row}>{['Today', 'Missed', 'Duas', 'Settings'].map(t => <Chip key={t} label={t} on={tab === t} onPress={() => setTab(t)} />)}</View>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        {tab === 'Today' && <>
          <View style={st.row}>
            <Chip label="Previous" onPress={() => setOffset(offset - 1)} />
            <Text style={st.text}>{offset === 0 ? 'Today' : day.toDateString()}</Text>
            <Chip label="Next" onPress={() => setOffset(Math.min(0, offset + 1))} />
          </View>
          {windows(day, s).map(w => {
            const done = s.log[key(day)]?.[w.name], live = now >= w.start && now < w.end;
            const status = done ? 'Prayed' : now >= w.end ? 'Missed' : live ? `${Math.ceil((w.end - now) / 60000)} min left` : 'Upcoming';
            return (
              <Pressable key={w.name} disabled={now < w.start} onPress={() => toggle(w.name)} style={[st.card, live && st.live]}>
                <View><Text style={st.big}>{w.name}</Text><Text style={st.dim}>{time(w.start)} to {time(w.end)}</Text></View>
                <Text style={[st.text, done && { color: '#8fd6a5' }, status === 'Missed' && { color: '#ff9b87' }]}>{status}</Text>
              </Pressable>
            );
          })}
          <Text style={st.dim}>Tap a prayer to mark it. For a qaza you made up, go back to that day and tap it.</Text>
        </>}
        {tab === 'Missed' && [['This week', 'week'], ['This month', 'month'], ['This year', 'year'], ['All time', 'total']].map(([l, k]) =>
          <View key={k} style={st.card}><Text style={st.text}>{l}</Text><Text style={st.big}>{count[k]}</Text></View>)}
        {tab === 'Duas' && DUAS.map((d, i) => <View key={i} style={st.dua}>
          <Text style={st.dim}>{d.when}</Text><Text style={st.ar}>{d.ar}</Text><Text style={st.ur}>{d.ur}</Text><Text style={st.text}>{d.en}</Text>
        </View>)}
        {tab === 'Settings' && <>
          <Text style={st.big}>Asr time</Text>
          <View style={st.row}><Chip label="Hanafi" on={s.hanafi} onPress={() => setS({ ...s, hanafi: true })} /><Chip label="Shafi'i, Maliki, Hanbali" on={!s.hanafi} onPress={() => setS({ ...s, hanafi: false })} /></View>
          <Text style={st.big}>Remind me before time ends</Text>
          <View style={st.row}>{[10, 20, 30].map(m => <Chip key={m} label={`${m} min`} on={s.before === m} onPress={() => setS({ ...s, before: m })} />)}</View>
          <Text style={st.dim}>{s.located ? 'Using your location.' : 'Using Karachi. Allow location and reopen the app for your own times.'}</Text>
        </>}
      </ScrollView>
    </SafeAreaView></SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0f2a33' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 8, justifyContent: 'center', alignItems: 'center' },
  chip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: '#3d6672' },
  on: { backgroundColor: '#e8c46a', borderColor: '#e8c46a' }, onText: { color: '#0f2a33', fontWeight: '700' },
  card: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 8, borderBottomWidth: 1, borderColor: '#24505c' },
  live: { borderLeftWidth: 4, borderLeftColor: '#e8c46a', backgroundColor: '#173a45' },
  dua: { paddingVertical: 16, gap: 10, borderBottomWidth: 1, borderColor: '#24505c' },
  text: { color: '#f2f6f5', fontSize: 16 }, dim: { color: '#9dbcc2', marginVertical: 6 },
  big: { color: '#f2f6f5', fontSize: 22, fontWeight: '700' },
  ar: { color: '#e8c46a', fontSize: 26, lineHeight: 46, textAlign: 'right', writingDirection: 'rtl' },
  ur: { color: '#f2f6f5', fontSize: 18, lineHeight: 34, textAlign: 'right', writingDirection: 'rtl' },
});
