# CampoverdeEstates.com

John Campoverde, REALTOR® · ClearView Realty · El Paso, TX

The site is already built. Everything visitors see is in `dist/`. Leads go to HubSpot through `netlify/functions/lead.mjs`. There's no build step, no npm install, and nothing to compile on Netlify.

## What's inside

| Folder or file | What it is |
|---|---|
| `dist/` | The finished website: 20 pages (10 English, 10 Spanish under `/es/`, including Privacy, Terms and Accessibility), sitemap, robots.txt, share image and 404 page |
| `netlify/functions/lead.mjs` | Receives form sign-ups at `/api/lead`, re-checks for spam, then creates or updates the HubSpot contact plus 4 follow-up tasks (now, day 1, day 3, day 7) |
| `netlify.toml` | Netlify settings, short URLs (e.g. `/buying-power`) and security headers |
| `src/`, `build.mjs` | Source of the page engine. Only needed when Claude rebuilds the site |

## Put it on Netlify (about 15 minutes)

1. **GitHub.** Create a free account at github.com if you don't have one. Click **New repository**, name it `campoverdeestates-site`, set it to **Private**, and create it. On the new repo page, click **uploading an existing file**, drag in everything from this folder (keep the folders), and click **Commit changes**.
2. **Netlify.** Click **Add new site**, then **Import an existing project**, then **GitHub**, and pick `campoverdeestates-site`. Netlify reads `netlify.toml` on its own: publish directory `dist`, no build command. Click **Deploy**.
3. **HubSpot key.**
   - In HubSpot, open the settings gear, go to **Integrations**, then **Private Apps**. HubSpot may label this "Legacy apps."
   - Create an app named "Website leads." Give it the contacts **read** and **write** scopes, and any **tasks** scope if one is listed.
   - Copy the token. **Don't paste it anywhere except the next step.**
4. **Netlify environment variable.** Go to **Site configuration**, then **Environment variables**, then **Add a variable**. Set the key to `HUBSPOT_TOKEN` and the value to the token, then save. Trigger a redeploy from **Deploys**, then **Trigger deploy**.
5. **Test it.** Open the `something.netlify.app` link Netlify gives you. Sign up with your own name and phone. Within seconds you should see a new HubSpot contact assigned to you, plus a "Text [name] now" task.
6. **Going live on CampoverdeEstates.com** happens only when you decide. See the checklist below. It's done in Netlify under **Domain management** and requires a DNS change where you bought the domain.

## Before pointing CampoverdeEstates.com here

- [x] TREC notices: your completed IABS and the Consumer Protection Notice are on the site (`/docs/`) and linked from the homepage footer.
- [ ] Have ClearView review the Privacy Policy, Terms of Use and Accessibility pages (`/privacy/`, `/terms/`, `/accessibility/`).
- [x] Headshot and About text are in.
- [x] Photos picked: 4 free Unsplash License photos (hero: Raul Miranda; Buy: Jakub Żerdzicki; Sell: Brian Zajac; Moving: Greg Bulla), loaded from Unsplash's image servers. Sample listing cards keep placeholders until real listings are connected.
- [ ] Get ClearView's approval for the consent line (English and Spanish), the disclaimers, and the team name.
- [ ] Have a native speaker read the Spanish pages.
- [x] Google booking link wired into every "Book a call" and "Pick a call time" button.
- [ ] Check how Google Search Console was verified. If it was an HTML tag or file, that tag or file has to be added to this site.
- [ ] Confirm the tax, insurance and closing-cost estimates with a lender and a title company.

## Change something later

Tell Claude what to change. Claude rebuilds `dist/` and gives you new files to upload to GitHub, and Netlify updates the site on its own within a minute.
