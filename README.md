# home-food-inventory-iphone-app

Pantry, the app in this repository.

Home inventory, shopping list, recipes and meal plan for two iPhones.

**[User manual (PDF)](docs/Pantry-User-Manual.pdf)**

## Set up (once)

### 1. Database (Supabase, free plan)
1. Create an account and a project at supabase.com.
2. SQL Editor: paste all of `supabase.sql` and run it.
3. Authentication -> Users -> Add user: one email and password for the household, with "Auto Confirm" on.
4. Authentication -> Sign In / Providers: turn **off** "Allow new users to sign up".
5. Copy the Project URL and the anon (publishable) key into `config.js`.
   Never put the `service_role` or secret key there.

### 2. Hosting
Any static host with HTTPS works. With GitHub Pages: put this folder in a repository,
then Settings -> Pages -> Deploy from a branch -> `main`, `/ (root)`.
On the free GitHub plan the repository must be public. That exposes the code,
not your data.

### 3. Both phones
Open the address in **Safari**, tap Share -> **Add to Home Screen**, open the new icon,
then sign in with the household account.

### Recipe import from a link (optional)
In Supabase: Edge Functions -> Deploy a new function -> Via Editor. Name it `Import-Recipe` (capitals matter),
replace the sample code with `supabase/functions/import-recipe/index.ts`, and deploy.
Then in the function's settings turn **off** "Verify JWT with legacy secret"
(the function checks the sign-in itself).

Recipes -> Find recipes on a site uses the same function: give it a search or category page.
After changing `index.ts`, paste it into the function again and redeploy.

## Good to know
- Without step 1, the app works on one device only. What you enter there is uploaded at first sign-in.
- If both of you edit the *same item* while one is offline, the later sync wins.
- Free Supabase projects pause after a period with no use; resume them from the dashboard.
- Settings (gear) -> Download a backup now and then.
- Run the tests with `npm test`.
