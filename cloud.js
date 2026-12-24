// 로그인과 저장소.
// index.html은 window.cloud.use('db')로 저장소를 받는다. 로그인이 끝나야 저장소를 건네준다.
//   db.collection('store').onSnapshot(함수)  내 기록이 바뀔 때마다 함수를 부른다 (폰에서 적으면 컴퓨터에도 바로)
//   db.doc('store/이름').update(고친 것)      고친 칸만 합쳐 넣는다
import { firebaseConfig } from "./config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithPopup, signOut, GoogleAuthProvider }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, setDoc }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = id => document.getElementById(id);
const isMap = v => v && typeof v === "object" && !Array.isArray(v);

// 첫 화면(로그인 칸). text 글, button 단추 글, act 눌렀을 때 할 일
function gate(text, button, act) {
  $("lgt").textContent = text;
  $("lgb").hidden = !button;
  $("lgb").textContent = button || "";
  $("lgb").onclick = act || null;
  $("lg").hidden = false;
}

// 이미 내용이 있는 칸에 빈 묶음({})을 합치면 통째로 비워진다. 그런 칸은 빼고 보낸다
function clean(patch, now) {
  const out = {};
  for (const k in patch) {
    const v = patch[k];
    if (v === undefined) continue;
    if (!isMap(v)) out[k] = v;
    else if (Object.keys(v).length || !isMap(now?.[k])) out[k] = clean(v, now?.[k]);
  }
  return out;
}

// Firestore는 묶음 안의 순서를 지켜 주지 않는다. 볼 때마다 순서가 바뀌지 않게 이름순으로 맞춘다
const tidy = v => Array.isArray(v) ? v.map(tidy)
  : isMap(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, tidy(v[k])])) : v;

function makeDb(fs, uid) {
  const path = `users/${uid}/store`;
  const latest = {};                                     // 서버에 있는 최신 내용
  const write = name => patch => setDoc(doc(fs, path, name), clean(patch, latest[name]), { merge: true });
  return {
    collection: () => ({
      onSnapshot: (next, fail) => onSnapshot(collection(fs, path), { includeMetadataChanges: true }, s => {
        s.docChanges().forEach(c => { if (c.type === "removed") delete latest[c.doc.id]; else latest[c.doc.id] = c.doc.data(); });
        if (!s.metadata.fromCache && s.empty) {
          gate("처음 왔어요. 지금까지 적은 기록 파일(첫프로젝트_보내기_….json)을 넣어 주세요.", "파일 고르기", () => $("bkf").click());
          $("lgs").hidden = false;
        } else if (!s.empty) $("lg").hidden = true;
        next({ docs: s.docs.map(d => ({ id: d.id, data: () => tidy(d.data()) })), metadata: s.metadata });
      }, e => {
        gate(e.code === "permission-denied"
          ? "이 구글 계정으로는 볼 수 없어요. 내 계정으로 다시 로그인하거나, Firestore 규칙에 적은 지메일을 확인해 주세요."
          : "연결이 끊겼어요. 잠시 뒤에 다시 열어 주세요.", "다른 계정으로 로그인", logout);
        fail?.(e);
      })
    }),
    doc: full => ({ update: write(full.split("/")[1]), set: write(full.split("/")[1]) })
  };
}

let auth;
const logout = async () => { await signOut(auth); location.reload(); };

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  gate("아직 준비 중이에요. config.js에 Firebase 값을 넣으면 열려요.");
} else {
  const app = initializeApp(firebaseConfig);
  const fs = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })   // 인터넷이 없어도 마지막 내용이 보인다
  });
  auth = getAuth(app);
  $("lgo").onclick = logout;
  let given = false;
  onAuthStateChanged(auth, user => {
    if (user) {
      $("lgo").hidden = false;
      if (!given) { given = true; $("lg").hidden = true; window.cloud.give(makeDb(fs, user.uid)); }
      return;
    }
    $("lgo").hidden = true;
    gate("돈과 공부 기록이라 로그인해야 보여요.", "Google로 로그인", async () => {
      $("lgb").disabled = true;
      try { await signInWithPopup(auth, new GoogleAuthProvider()); }
      catch (e) {
        $("lgt").textContent = e.code === "auth/unauthorized-domain"
          ? "이 주소가 아직 허락되지 않았어요. Firebase 콘솔의 Authentication → 설정 → 승인된 도메인에 이 주소를 넣어 주세요."
          : e.code === "auth/popup-blocked" ? "팝업이 막혔어요. 이 사이트의 팝업을 허용한 다음 다시 눌러 주세요."
          : e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request" ? "로그인 창이 닫혔어요. 다시 눌러 주세요."
          : `로그인하지 못했어요. (${e.code || e.message})`;
      }
      $("lgb").disabled = false;
    });
  });
}
