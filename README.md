# MtG Dark War Survival Guide

The [MtG] Mutagen ZooLab alliance guide, live at https://mtgdarkwar.com

A fan-made guide, not affiliated with the makers of Dark War Survival.


## Weekly reports
Save each one as `reports/YYYY-MM-DD.json` (same shape as the existing file, one entry per language), then add its date at the front of `REPORTS` in `index.html`. The first date is "this week's report"; the rest appear under Previous reports.

## Monthly Wrapped
One file a month in `wrapped/YYYY-MM.json` (numbers, names and text per language). Add the month at the front of `WRAPS` in `index.html`. Its banner sits at the top of the newest weekly report until the 8th of the next month, then only under Previous reports. Direct link: `/#wrapped-YYYY-MM`. The "Mutants you love" slide is live while `round` matches the running vote; before starting a new round, copy the final names, pictures and vote counts into `loved`.

## Coming up and Mutant of the Week
Both live in `home.json`.
- `events`: `{"t":13,"at":"2027-01-02T12:00","mins":60,"round":1}`. `t` is the topic number (13 Frankenstein, 14 Capital Clash, 15 Territory and Armoury, 17 Black Gold, 18 Muta Beasts). `at` is server time (server midnight is 02:00 UTC). `round` is optional. Past events drop off by themselves, and the card hides when there are none.
- `mutant`: `{"name":"...","art":"fox","why":{"en":"...","de":"..."}}`. `art` is a picture in `media/art`. Use `null` before there is a winner.

- `vote`: the running vote. `round` is its date, `people` are the names already in, with starting votes and a reason per language. Votes people send are added on top. Start a new `round` date each week.

## Searches that found nothing
`functions/api/missed.js` counts them in a Cloudflare D1 database bound to the Pages project as `DB`. `search.html` (mtgdarkwar.com/search) shows them to anyone with the address. Votes on that page need Blair's private link.

## Reasons people write
Votes count as soon as they are sent. After a quick AI check the reason goes on the vote page (anything that fails waits on /search for Blair) and `functions/_translate.js` translates it into all 20 languages with Workers AI (binding `AI` on the Pages project). Blair can hide any reason from the same page. Names of senders are never sent to the public site.
