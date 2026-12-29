import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, Linking, StatusBar, StyleSheet, AppState } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as N from 'expo-notifications';
import { windows, record, status, key, addDays, NAMES } from './logic';
import { useCloud } from './sync';
import { DUAS, NAMAZ, MULK } from './duas';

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
  for (let i = 0; i < 7; i++) {
    const d = addDays(new Date(), i), date = new Date(d);
    date.setHours(s.mulkHour ?? 22, 0, 0, 0);
    if (date > new Date() && !s.mulk?.[key(d)]) await N.scheduleNotificationAsync({ content: { title: 'Surah Mulk', body: 'Sone se pehle Surah Mulk parh lein.' }, trigger: { type: N.SchedulableTriggerInputTypes.DATE, date, channelId: 'namaz' } });
  }
}).catch(console.warn));

const COLOR = { prayed: '#8fd6a5', qaza: '#e8c46a', missed: '#ff9b87' };
const time = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function App() {
  const [s, setS] = useState(null);
  const [tab, setTab] = useState('Today');
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(new Date());
  const [period, setPeriod] = useState('Week');
  const [filter, setFilter] = useState('All');
  const [dua, setDua] = useState('');
  const [meaning, setMeaning] = useState('');
  const [link, setLink] = useState('');

  const cloud = useCloud(s, setS);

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
  const day = addDays(base, offset), custom = s.custom ?? [];
  const rec = tab === 'Record' ? record(s, now, period) : null;
  const mark = (n, v) => setS({ ...s, log: { ...s.log, [key(day)]: { ...s.log[key(day)], [n]: status(s, day, { name: n }, now) === v ? false : v } } });
  const block = (d, i) => <View key={i} style={st.dua}><Text style={st.dim}>{d.when}</Text><Text style={st.ar}>{d.ar}</Text><Text style={st.ur}>{d.ur}</Text><Text style={st.text}>{d.en}</Text></View>;
  const mulkDay = key(base), nights = n => Array.from({ length: n }, (_, i) => key(addDays(base, -i))).filter(k => s.mulk?.[k]).length;
  const Chip = ({ label, on, onPress }) => <Pressable onPress={onPress} style={[st.chip, on && st.on]}><Text style={[st.text, on && st.onText]}>{label}</Text></Pressable>;

  return (
    <SafeAreaProvider><SafeAreaView style={st.page}>
      <StatusBar barStyle="light-content" backgroundColor="#0b1f27" />
      <View style={st.header}><Text style={st.big}>{tab === 'Today' ? 'Namaz' : tab}</Text><Chip label="⚙" on={tab === 'Settings'} onPress={() => setTab('Settings')} /></View>
      <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        {tab === 'Today' && <>
          {(() => {
            const all = [...windows(base, s), ...windows(addDays(base, 1), s)];
            const cur = all.find(w => now >= w.start && now < w.end), next = all.find(w => w.start > now);
            const w = cur || next, mins = Math.ceil(((cur ? w.end : w.start) - now) / 60000);
            return <View style={st.hero}>
              <Text style={st.heroSmall}>{cur ? 'Abhi ka waqt' : 'Agli namaz'}</Text>
              <Text style={st.heroBig}>{w.name}</Text>
              <Text style={st.heroSmall}>{Math.floor(mins / 60)}h {mins % 60}m {cur ? 'baqi' : 'mein'}</Text>
            </View>;
          })()}
          <View style={st.row}>
            <Chip label="Previous" onPress={() => setOffset(offset - 1)} />
            <Text style={st.text}>{offset === 0 ? 'Today' : day.toDateString()}</Text>
            <Chip label="Next" onPress={() => setOffset(Math.min(0, offset + 1))} />
          </View>
          {windows(day, s).map(w => {
            const v = status(s, day, w, now), live = now >= w.start && now < w.end;
            const label = { prayed: 'Prayed', qaza: 'Qaza parhi', missed: 'Missed' }[v] || (live ? `${Math.ceil((w.end - now) / 60000)} min left` : 'Upcoming');
            return (
              <View key={w.name} style={[st.dua, live && st.live]}>
                <Text style={st.big}>{w.name}: <Text style={[st.text, { color: COLOR[v] || '#f2f6f5' }]}>{label}</Text></Text>
                <Text style={st.dim}>{time(w.start)} to {time(w.end)}</Text>
                {now >= w.start && <View style={[st.row, { justifyContent: 'flex-start', paddingHorizontal: 0 }]}>
                  {(live || v === 'prayed') && <Chip label="✓ Prayed" on={v === 'prayed'} onPress={() => mark(w.name, 'prayed')} />}
                  {now >= w.end && v !== 'prayed' && <Chip label="Qaza parh li" on={v === 'qaza'} onPress={() => mark(w.name, 'qaza')} />}
                </View>}
              </View>
            );
          })}
        </>}
        {rec && <>
          <View style={st.row}>{['Week', 'Month', 'Year'].map(p => <Chip key={p} label={p} on={period === p} onPress={() => setPeriod(p)} />)}</View>
          {[['Namaz', 'Prayed', 'Missed', 'Qaza'], ...NAMES.map(n => [n, rec.sum[n].prayed, rec.sum[n].missed, rec.sum[n].qaza]), ['Total', ...['prayed', 'missed', 'qaza'].map(k => NAMES.reduce((a, n) => a + rec.sum[n][k], 0))]].map((r, i) =>
            <View key={i} style={st.tr}>{r.map((c, j) => <Text key={j} style={[st.td, j === 0 && { flex: 1.5 }]}>{c}</Text>)}</View>)}
          {period !== 'Year' && <>
            <Text style={st.dim}>✓ parhi, ✗ missed (baqi), Q qaza parhi</Text>
            {[{ head: true }, ...rec.days].map((r, i) => <View key={i} style={st.tr}>
              <Text style={[st.td, { flex: 1.5 }]}>{r.head ? 'Date' : `${r.d.getDate()}/${r.d.getMonth() + 1}`}</Text>
              {r.head ? NAMES.map(n => <Text key={n} style={st.td}>{n.slice(0, 3)}</Text>) : r.list.map((v, j) => <Text key={j} style={[st.td, { color: COLOR[v] }]}>{{ prayed: '✓', missed: '✗', qaza: 'Q' }[v] || '-'}</Text>)}
            </View>)}
          </>}
        </>}
        {tab === 'Namaz' && NAMAZ.map(block)}
        {tab === 'Duas' && <>
          <View style={st.row}>{['All', ...NAMES].map(n => <Chip key={n} label={n} on={filter === n} onPress={() => setFilter(n)} />)}</View>
          <TextInput style={st.input} multiline placeholder="Apni dua likhein" placeholderTextColor="#9dbcc2" value={dua} onChangeText={setDua} />
          <TextInput style={st.input} multiline placeholder="Tarjuma (optional)" placeholderTextColor="#9dbcc2" value={meaning} onChangeText={setMeaning} />
          <TextInput style={st.input} autoCapitalize="none" placeholder="Social media link (optional)" placeholderTextColor="#9dbcc2" value={link} onChangeText={setLink} />
          <Chip label={filter === 'All' ? 'Har namaz ke liye add karein' : `${filter} ke liye add karein`} onPress={() => { if (!dua.trim() && !link.trim()) return; setS({ ...s, custom: [...custom, { id: Date.now(), prayer: filter, text: dua.trim(), meaning: meaning.trim(), link: link.trim() }] }); setDua(''); setMeaning(''); setLink(''); }} />
          {custom.filter(c => filter === 'All' || c.prayer === 'All' || c.prayer === filter).map(c => <View key={c.id} style={st.dua}>
            <Text style={st.dim}>{c.prayer === 'All' ? 'Har namaz ke baad' : `${c.prayer} ke baad`}</Text>
            <Text style={st.ar}>{c.text}</Text>{!!c.meaning && <Text style={st.text}>{c.meaning}</Text>}
            {!!c.link && <Chip label="Link kholein" onPress={() => Linking.openURL(c.link.startsWith('http') ? c.link : `https://${c.link}`).catch(() => {})} />}
            <Chip label="Delete" onPress={() => setS({ ...s, custom: custom.filter(x => x.id !== c.id) })} />
          </View>)}
          {DUAS.map(block)}
        </>}
        {tab === 'Mulk' && <>
          <Chip label={s.mulk?.[mulkDay] ? '✓ Aaj raat parh li' : 'Parh li? Tick karein'} on={!!s.mulk?.[mulkDay]} onPress={() => setS({ ...s, mulk: { ...s.mulk, [mulkDay]: !s.mulk?.[mulkDay] } })} />
          <Text style={st.dim}>Pichle 7 din: {nights(7)}/7, pichle 30 din: {nights(30)}/30</Text>
          <Text style={st.dim}>Reminder ka time</Text>
          <View style={st.row}>{[21, 22, 23].map(h => <Chip key={h} label={`${h - 12} PM`} on={(s.mulkHour ?? 22) === h} onPress={() => setS({ ...s, mulkHour: h })} />)}</View>
          <Text style={st.ar}>بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ</Text>
          {MULK.map((v, i) => <Text key={i} style={st.ar}>{v} ({i + 1})</Text>)}
        </>}
        {tab === 'Settings' && <>
          <View style={st.dua}>
            <Text style={st.big}>Backup</Text>
            <Text style={st.text}>{cloud.user ? cloud.user.email : 'Data mehfooz rakhne ke liye sign in karein.'}</Text>
            {!!cloud.message && <Text style={st.dim}>{cloud.message}</Text>}
            {cloud.user ? <><Chip label="Dobara sync karein" onPress={cloud.login} /><Chip label="Sign out" onPress={cloud.logout} /></> : <Chip label="Google se sign in" onPress={cloud.login} />}
          </View>
          <Text style={st.big}>Asr time</Text>
          <View style={st.row}><Chip label="Hanafi" on={s.hanafi} onPress={() => setS({ ...s, hanafi: true })} /><Chip label="Shafi'i, Maliki, Hanbali" on={!s.hanafi} onPress={() => setS({ ...s, hanafi: false })} /></View>
          <Text style={st.big}>Remind me before time ends</Text>
          <View style={st.row}>{[10, 20, 30].map(m => <Chip key={m} label={`${m} min`} on={s.before === m} onPress={() => setS({ ...s, before: m })} />)}</View>
          <Text style={st.dim}>{s.located ? 'Using your location.' : 'Using Karachi. Allow location and reopen the app for your own times.'}</Text>
        </>}
      </ScrollView>
      <View style={st.nav}>{[['Today', '🕌'], ['Record', '📊'], ['Namaz', '📖'], ['Duas', '🤲'], ['Mulk', '🌙']].map(([n, icon]) =>
        <Pressable key={n} onPress={() => setTab(n)} style={st.navItem}><Text style={{ fontSize: 22, opacity: tab === n ? 1 : 0.45 }}>{icon}</Text><Text style={{ color: tab === n ? '#e8c46a' : '#9dbcc2', fontSize: 12 }}>{n}</Text></Pressable>)}</View>
    </SafeAreaView></SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0b1f27' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 8, justifyContent: 'center', alignItems: 'center' },
  chip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: '#3d6672' },
  on: { backgroundColor: '#e8c46a', borderColor: '#e8c46a' }, onText: { color: '#0f2a33', fontWeight: '700' },
  card: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18, marginBottom: 10, borderRadius: 16, backgroundColor: '#12303a' },
  live: { borderWidth: 2, borderColor: '#e8c46a' },
  dua: { padding: 16, gap: 8, marginBottom: 12, borderRadius: 16, backgroundColor: '#12303a' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 8 },
  hero: { backgroundColor: '#e8c46a', borderRadius: 22, padding: 22, marginVertical: 8 }, heroSmall: { color: '#0b1f27', fontSize: 15 }, heroBig: { color: '#0b1f27', fontSize: 38, fontWeight: '800' },
  nav: { flexDirection: 'row', backgroundColor: '#12303a', paddingVertical: 8 }, navItem: { flex: 1, alignItems: 'center' },
  tr: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderColor: '#24505c' }, td: { flex: 1, color: '#f2f6f5', textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#3d6672', borderRadius: 10, padding: 12, marginBottom: 8, color: '#f2f6f5' },
  text: { color: '#f2f6f5', fontSize: 16 }, dim: { color: '#9dbcc2', marginVertical: 6 },
  big: { color: '#f2f6f5', fontSize: 22, fontWeight: '700' },
  ar: { color: '#e8c46a', fontSize: 26, lineHeight: 46, textAlign: 'right', writingDirection: 'rtl' },
  ur: { color: '#f2f6f5', fontSize: 18, lineHeight: 34, textAlign: 'right', writingDirection: 'rtl' },
});
