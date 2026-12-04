# Firebase Backend Setup (Spark Free Plan)

StudyHub is configured to run on the **Firebase Spark (free) plan** by pairing Firebase Auth, Firestore, and Storage with **Vercel Serverless Functions** (`/api/*`). You do **not** need to upgrade to the Blaze plan.

## 1. Create a Firebase Project
1. Open the Firebase Console and create a new project (keep it on the free **Spark** plan).
2. Enable **Authentication** -> **Email/Password** sign-in provider.
3. Enable **Cloud Firestore** in production mode.
4. Enable **Firebase Storage**.

## 2. Deploy Security Rules & Indexes (Free on Spark)
```bash
npx firebase-tools login
npx firebase-tools use <YOUR_PROJECT_ID>
npx firebase-tools deploy --only firestore:rules,firestore:indexes,storage
```

## 3. Generate a Service Account Key for Vercel `/api`
1. In Firebase Console -> **Project Settings -> Service Accounts**, click **Generate new private key**.
2. Keep this JSON file secure and **never commit it to Git**.
3. Add its contents (raw JSON or base64-encoded) to Vercel as the `FIREBASE_SERVICE_ACCOUNT_KEY` environment variable (see [DEPLOYMENT.md](DEPLOYMENT.md)).

## 4. Authorized Domains
In Firebase Console -> Authentication -> Settings -> Authorized domains, add your production Vercel domain and any custom domains.
