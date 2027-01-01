# Browser tests

These run the built page in Chromium against a made-up Deluge (`FakeDeluge` in `storm.ts`), so nothing else has to be
running.

```
cd frontend
npm run build:prod
cd browser-tests
npm install
npx playwright install chromium
npm test
```

They have their own `package.json`, as Playwright needs a newer Node than the page's build does.
