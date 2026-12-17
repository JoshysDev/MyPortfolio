# Portfolio

Static site (HTML/CSS/JS) plus one Vercel serverless function (`api/contact.js`) that emails contact form submissions.

## 1. Get an email service key (free)
1. Sign up at https://resend.com and create an API key.
2. Without a verified domain, Resend only delivers to the email you signed up with, which is fine for a personal portfolio.

## 2. Deploy to Vercel
**With GitHub (recommended)**
1. Push this folder to a new GitHub repository.
2. Go to https://vercel.com/new, import the repository, and leave all build settings as default (no framework, no build command).
3. Before clicking Deploy, open **Environment Variables** and add:
   - `RESEND_API_KEY` = your Resend key
   - `CONTACT_TO_EMAIL` = the email where you want to receive messages
4. Click Deploy. Your site will be live at `your-project.vercel.app`.

**With the CLI**
```
npm i -g vercel
vercel            # follow the prompts
vercel env add RESEND_API_KEY
vercel env add CONTACT_TO_EMAIL
vercel --prod
```

If you add the variables after the first deploy, redeploy once so they take effect.

## 3. Test locally
Opening `index.html` directly shows the site, but the form needs the function. Run `vercel dev` in this folder instead.

## Things to fill in
- Social links in `index.html` (`href="#"` on GitHub, Facebook, TikTok, X).
- Project cards (keep both groups in `.marquee-track` identical).
