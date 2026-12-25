import { useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, Linking, StyleSheet } from 'react-native';
import * as Picker from 'expo-document-picker';

const call = (url, method = 'GET', body) => new Promise((ok, no) => {
  const x = new XMLHttpRequest();
  x.open(method, url);
  if (typeof body === 'string') x.setRequestHeader('Content-Type', 'application/json');
  x.timeout = 30000;
  x.onload = () => {
    try {
      const d = JSON.parse(x.responseText);
      x.status < 300 ? ok(d) : no(new Error(String(d.detail)));
    } catch { no(new Error('Server error ' + x.status)); }
  };
  x.onerror = x.ontimeout = () => no(new Error('Cannot reach the server. Check the address.'));
  x.send(body);
});

const Btn = ({ title, onPress, quiet }) => (
  <Pressable onPress={onPress} style={[s.btn, quiet && s.quiet]}>
    <Text style={[s.btnText, quiet && { color: '#1B2A41' }]}>{title}</Text>
  </Pressable>
);

export default function App() {
  const [api, setApi] = useState('http://192.168.1.5:8000');
  const [subjects, setSubjects] = useState([]);
  const [sid, setSid] = useState(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [report, setReport] = useState(null);
  const [msg, setMsg] = useState('Enter your server address, then load subjects.');

  const run = async (fn) => {
    setMsg('Working…');
    try { setMsg((await fn()) || ''); } catch (e) { setMsg(e.message); }
  };
  const load = async () => setSubjects(await call(api + '/subjects'));
  const pick = async () => {
    const r = await Picker.getDocumentAsync({ copyToCacheDirectory: true });
    if (r.canceled) return null;
    const a = r.assets[0];
    const f = new FormData();
    f.append('file', { uri: a.uri, name: a.name, type: a.mimeType || 'application/octet-stream' });
    return f;
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>Where is the class stuck?</Text>
      <TextInput style={s.input} value={api} onChangeText={setApi} autoCapitalize="none" />
      <Btn title="Load subjects" onPress={() => run(load)} />
      {!!msg && <Text style={s.msg}>{msg}</Text>}

      <Text style={s.head}>Add a subject</Text>
      <TextInput style={s.input} value={name} onChangeText={setName} placeholder="Subject name" />
      <Btn title="Upload syllabus (PDF, DOCX, TXT)" onPress={() => run(async () => {
        if (!name.trim()) return 'Type the subject name first.';
        const f = await pick();
        if (!f) return;
        f.append('name', name.trim());
        const r = await call(api + '/subjects', 'POST', f);
        setSid(r.id); setReport(null); await load();
        return `Found ${r.concepts} concepts.`;
      })} />

      <View style={s.row}>
        {subjects.map((x) => (
          <Btn key={x.id} title={x.name} quiet={x.id !== sid}
            onPress={() => { setSid(x.id); setReport(null); }} />
        ))}
      </View>

      {sid && <>
        <Text style={s.head}>What confused you?</Text>
        <TextInput style={[s.input, { height: 90 }]} multiline value={note} onChangeText={setNote}
          placeholder="Anonymous. One point per line." />
        <Btn title="Send feedback" onPress={() => run(async () => {
          if (!note.trim()) return 'Write something first.';
          await call(`${api}/subjects/${sid}/feedback`, 'POST', JSON.stringify({ text: note }));
          setNote('');
          return 'Feedback sent.';
        })} />
        <Btn quiet title="Upload test results (CSV)" onPress={() => run(async () => {
          const f = await pick();
          if (!f) return;
          const r = await call(`${api}/subjects/${sid}/assessments`, 'POST', f);
          return `Added ${r.added} questions.`;
        })} />
        <Btn title="Show friction report" onPress={() => run(async () => {
          setReport(await call(`${api}/subjects/${sid}/report`));
        })} />
      </>}

      {report && !report.items.length && <Text style={s.msg}>No matches yet. Add feedback or results.</Text>}
      {report?.items.map((i) => {
        const heat = i.score >= 60 ? '#C2413B' : i.score >= 35 ? '#E8A317' : '#2E7D5B';
        return (
          <View key={i.unit + i.concept} style={[s.card, { borderLeftColor: heat }]}>
            <Text style={s.concept}>{i.concept}</Text>
            <Text style={s.small}>{i.unit}</Text>
            <View style={s.track}><View style={{ width: `${i.score}%`, height: 8, backgroundColor: heat }} /></View>
            <Text>Friction {i.score}/100, feedback mentions: {i.mentions}</Text>
            {i.error !== null && <Text>Latest error rate {i.error}%, high in {i.repeated} test(s)</Text>}
            {i.change !== null && <Text>Change since first test: {i.change > 0 ? '+' : ''}{i.change} points</Text>}
            {i.examples.map((e, n) => <Text key={n} style={s.small}>“{e}”</Text>)}
            <Text style={s.link} onPress={() => Linking.openURL(i.video)}>Find videos</Text>
            <Text style={s.link} onPress={() => Linking.openURL(i.reading)}>Find notes</Text>
          </View>
        );
      })}
      {!!report?.unmatched.length && <>
        <Text style={s.head}>Not matched to the syllabus</Text>
        {report.unmatched.map((t, n) => <Text key={n} style={s.small}>{t}</Text>)}
      </>}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F3F6F8' },
  body: { padding: 20, paddingTop: 56, paddingBottom: 48, gap: 10 },
  title: { fontSize: 28, fontWeight: '800', color: '#1B2A41' },
  head: { fontSize: 18, fontWeight: '700', color: '#1B2A41', marginTop: 14 },
  input: { backgroundColor: '#fff', color: '#1B2A41', borderWidth: 1, borderColor: '#C5CFD8', borderRadius: 8, padding: 12 },
  btn: { backgroundColor: '#1B2A41', borderRadius: 8, padding: 13, alignItems: 'center' },
  quiet: { backgroundColor: '#DDE5EB' },
  btnText: { color: '#fff', fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  msg: { color: '#52606D' },
  card: { backgroundColor: '#fff', borderLeftWidth: 6, padding: 14, gap: 4 },
  concept: { fontSize: 17, fontWeight: '700', color: '#1B2A41' },
  small: { color: '#52606D' },
  track: { height: 8, backgroundColor: '#E5EAEE' },
  link: { color: '#1D5FA8', paddingVertical: 6, fontWeight: '600' },
});
