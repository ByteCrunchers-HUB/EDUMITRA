<<<<<<< HEAD
# Academic Friction Detector

Syllabus upload -> concepts. Anonymous feedback + test results -> ranked friction report with study links.
Friction score = 60% latest error rate + 40% feedback share (x4, capped).

## 1. Run the backend (Python 3.10+)
    cd backend
    pip install -r requirements.txt
    uvicorn main:app --host 0.0.0.0 --port 8000
Test in a browser: http://localhost:8000/docs

## 2. Run the app (Node.js LTS)
    npx create-expo-app@latest friction-app --template blank
    cd friction-app
    npx expo install expo-document-picker expo-build-properties
Replace friction-app/App.js with app/App.js, then `npx expo start` and scan the QR code with Expo Go.
Phone and laptop must share Wi-Fi. In the app, enter http://<laptop-IP>:8000 (find the IP with `ipconfig`).

## 3. Build and download the APK
In app.json, inside "expo", add to the "plugins" list (create it if missing):

    ["expo-build-properties", { "android": { "usesCleartextTraffic": true } }]

This lets the APK call an http:// server. Then create eas.json next to app.json:

    { "build": { "preview": { "android": { "buildType": "apk" } } } }

Then:

    npm install -g eas-cli
    eas login          (free account at expo.dev)
    eas build -p android --profile preview

When the build finishes, open the link it prints, download the .apk on your phone,
allow "Install unknown apps" and install it.

## 4. Demo
Upload samples/dbms_syllabus.txt, paste samples/dbms_feedback.txt into the feedback box,
upload samples/dbms_results.csv, then open the report.

## Limits (say these in your viva)
- NLP is TF-IDF text similarity; it misses synonyms. Next step: embeddings or an LLM for concept mapping.
- No topic modeling or knowledge graph yet (only unit -> concept hierarchy).
- No login: anyone who reaches the server can upload. Add teacher authentication before real use.
- Feedback text is stored as typed, so students should not include names.
=======
"# EDUMITRA" 
>>>>>>> b00f8d93d3ce2619f3fe632a3bcfaf0db3694a00
