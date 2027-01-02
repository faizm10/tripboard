/**
 * Release history shown at /changelog and in the footer. Newest first.
 *
 * Every pull request that changes what people see adds an entry at the top
 * and bumps `version` in package.json to match (see AGENTS.md). 1.x is Tripboard
 * before AI; 2.x starts at 2.29.0, when the trip assistant arrived. Entries up
 * to 2.41.0 were rebuilt from the merged pull requests on GitHub, one minor
 * version per PR number.
 */
export type ChangelogEntry = {
  version: string;
  /** YYYY-MM-DD, the day it merged (or is expected to). */
  date: string;
  title: string;
  pr?: number;
  changes: string[];
};

export const REPO_URL = "https://github.com/faizm10/tripboard";

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "2.92.0",
    date: "2027-01-01",
    title: "See what's new on your trip",
    pr: 83,
    changes: [
      "Plan with Claude and Add to calendar carry a small New label until you open them.",
    ],
  },
  {
    version: "2.91.0",
    date: "2027-01-01",
    title: "How to plan your trip from Claude",
    pr: 81,
    changes: [
      "Tap Plan with Claude on any trip to see how to connect Claude and what to ask it, with messages that name your trip.",
      "Add to Claude opens Claude with Tripboard's name and address already filled in. Once it's connected, Ask opens a chat with your message ready.",
      "Ask for places, day notes, agenda text or costs in Claude. They arrive on your board as a draft, and nothing changes until someone on the trip applies it.",
    ],
  },
  {
    version: "2.90.0",
    date: "2027-01-01",
    title: "Your trip in your own calendar",
    pr: 78,
    changes: [
      "Tap Add to calendar on a trip to get a private link that keeps the trip up to date in Google Calendar, Apple Calendar or Outlook.",
      "Choose separate events for each journey, stay and day, or one event for the whole trip.",
      "Notes are left out of the link. You can replace it or turn it off whenever you like, and it stops working if you leave the trip.",
      "Calendar apps decide how often to check for changes, and some take a day or more. You can still download a one-time copy.",
    ],
  },
  {
    version: "2.89.0",
    date: "2027-01-01",
    title: "Light and dark appearance",
    pr: 77,
    changes: [
      "Tripboard now matches your device's light or dark setting. Tap the sun or moon in the header to switch, and this browser remembers your choice. The maps follow it too.",
    ],
  },
  {
    version: "2.88.3",
    date: "2027-01-01",
    title: "Forwarded booking emails arrive again",
    pr: 79,
    changes: [
      "Booking emails you forward to a trip's address now show up for review. A mistake in checking who sent them was stopping them.",
    ],
  },
  {
    version: "2.88.2",
    date: "2027-01-01",
    title: "Find a place in the list from its map pin",
    pr: 76,
    changes: [
      "Choose a place on the map to jump to its highlighted row. On your phone, tap View details to see the highlighted place in the list.",
    ],
  },
  {
    version: "2.88.1",
    date: "2027-01-01",
    title: "Day plan maps follow your edits",
    pr: 75,
    changes: [
      "When you move or remove a stop in your day plan, the map updates the pin numbers and the lines between stops.",
    ],
  },
  {
    version: "2.88.0",
    date: "2026-12-31",
    title: "Opening hours when you ask",
    pr: 74,
    changes: [
      "In your day plan, tap Hours on a stop to see whether it's open that day.",
      "Saved places and day plan stops now show their category's icon instead of a tiny photo.",
      "Searching for a place or hotel waits until you pause typing, so results no longer jump around with every letter.",
    ],
  },
  {
    version: "2.87.0",
    date: "2026-12-31",
    title: "Watch the demo on the homepage",
    pr: 71,
    changes: [
      "The homepage now opens with a 36-second demo in place of the New York map: a trip going from the group chat to a shared plan, with bookings, Claude and split costs along the way.",
      "It plays silently while it is on screen, and you can pause it. If your device is set to reduce motion, it waits for you to press play.",
    ],
  },
  {
    version: "2.86.0",
    date: "2026-12-30",
    title: "A clearer account page and model menu",
    pr: 67,
    changes: [
      "The Ask AI model menu has a new look, with your models grouped by provider and one link to connect the rest.",
      "TripGuard alerts are now proper switches, so you can see at a glance what is on.",
      "Connected apps shows which apps are connected, hides the steps you no longer need, and updates when you come back to the page.",
      "ChatGPT now shows as coming soon under Connected apps, because it only allows custom apps on Business, Enterprise and Edu workspaces for now.",
    ],
  },
  {
    version: "2.85.0",
    date: "2026-12-30",
    title: "Use Tripboard from Claude and ChatGPT",
    pr: 66,
    changes: [
      "Connect Claude, ChatGPT and other apps to your account, and ask about your trips there on the plan you already have.",
      "Those apps can send drafts with places, day notes, agenda text and costs. A banner on the trip lets you review them, and nothing changes until someone on the trip applies one.",
      "Your account page has the address to copy, the steps to connect, and a Disconnect button for each app.",
      "Costs without a date now save when you apply a draft from Ask AI.",
    ],
  },
  {
    version: "2.84.1",
    date: "2026-12-27",
    title: "Booking import stops missing bookings in longer emails",
    pr: 64,
    changes: [
      "Emails with several bookings, like a bus and a hotel together, no longer come back as \u201cno bookings\u201d because the AI ran out of room to answer.",
      "If the AI can\u2019t give a usable answer, Tripboard now says so and asks you to try again.",
    ],
  },
  {
    version: "2.84.0",
    date: "2026-12-27",
    title: "Grok, always-current models and a cleaner message box in the trip assistant",
    pr: 63,
    changes: [
      "Connect your own xAI key on your account page to get answers from Grok.",
      "Models from your own keys now update themselves: pick Claude Opus once and you move to each new Opus as soon as your key can use it. The free models move up the same way.",
      "The model menu now sits inside the message box, which no longer shows a scrollbar before you type.",
      "Once you\u2019ve added a key, the menu also shows the providers you haven\u2019t connected yet, with a link to add them.",
    ],
  },
  {
    version: "2.83.0",
    date: "2026-12-24",
    title: "Map legend for pin colours",
    pr: 62,
    changes: [
      "The map legend now shows what each pin colour means (Eat, Drink, See, Shop, Stay, Transit, Other), with how many of each are on the map.",
      "It also explains stop numbers and the dashed pins for places that still need a day.",
    ],
  },
  {
    version: "2.82.0",
    date: "2026-12-24",
    title: "Cleaner map pins",
    pr: 62,
    changes: [
      "Map pins are now small flat dots in each category's colour, with the same line icons as the place list instead of emoji stickers.",
      "On a day route, each pin shows its stop number, so it lines up with the lines between stops.",
      "Places that still need a day show as a dashed outline, and your hotel uses a bed icon instead of an \"H\".",
    ],
  },
  {
    version: "2.81.0",
    date: "2026-12-24",
    title: "Lines between stops and a transit map",
    pr: 62,
    changes: [
      "When you open a day, the map draws a line between each pair of stops, showing how you get there: a saved ride in its line's colour, or a faint dashed line where nothing is planned yet.",
      "Saved subway and train rides follow their real route on the map, including the walks to and from stations.",
      "With Plan a route on, each leg follows the streets and shows its own walking, cycling or driving time.",
      "Hover or tap a line to see where it goes and how long it takes. A legend in the corner explains each line style.",
      "A new Transit button on the map shows subway, tram and rail lines with their stations. Your choice is remembered in this browser.",
    ],
  },
  {
    version: "2.80.0",
    date: "2026-12-24",
    title: "Planning page retired",
    pr: 62,
    changes: [
      "The Planning page is gone, along with its draft paths, research chat and ChatGPT and MCP connections. Plan with Ask AI on the trip page instead.",
      "Coach and train times between cities still show in the day plan's transit options.",
    ],
  },
  {
    version: "2.79.0",
    date: "2026-12-24",
    title: "TripGuard focuses on weather and travel advice",
    pr: 62,
    changes: [
      "TripGuard no longer watches flight status, so the flight list and Watch switches are gone from the TripGuard panel.",
      "Rebooking suggestions and passenger rights notes went with it, since they only came from flight problems.",
      "TripGuard keeps checking the forecast for each city and government travel advice for each country before you go.",
    ],
  },
  {
    version: "2.78.1",
    date: "2026-12-24",
    title: "Trip pages load again with TripGuard",
    pr: 62,
    changes: [
      "Fixed trip pages failing to load with “This page couldn’t load” while TripGuard looked up recent alerts.",
      "Fixed TripGuard's scheduled weather, travel advice and flight checks failing before they started.",
    ],
  },
  {
    version: "2.78.0",
    date: "2026-12-23",
    title: "AI runs, cost and kill switches in admin",
    pr: 62,
    changes: [
      "Admins get an AI page showing every agent run by task and model, with tokens, failures, speed and cost.",
      "Each TripGuard part (flight checks, weather and advice, recovery plans, alerts, morning briefs, forwarded emails) can be switched off on its own if something goes wrong.",
    ],
  },
  {
    version: "2.77.0",
    date: "2026-12-23",
    title: "TripGuard alerts by iMessage",
    pr: 62,
    changes: [
      "Get TripGuard alerts and the morning brief as iMessages: add your mobile number in your account, then send one message to the number Tripboard shows you to finish.",
      "Reply STOP at any time to turn iMessage alerts off.",
    ],
  },
  {
    version: "2.76.0",
    date: "2026-12-23",
    title: "A morning brief on every travel day",
    pr: 62,
    changes: [
      "At 7am where you wake up, everyone on the trip gets a short brief: today's journeys, the weather at your hotel, what's planned, notes for the day, where you sleep tonight, and anything TripGuard is worried about.",
      "Turn the morning brief off in your account under TripGuard alerts.",
    ],
  },
  {
    version: "2.75.0",
    date: "2026-12-23",
    title: "Know what you're owed when a flight goes wrong",
    pr: 62,
    changes: [
      "Cancelled, delayed and diverted flight alerts now explain your rights under the rules that cover the flight (EU and UK rules, Canada's Air Passenger Protection Regulations, and US refund rules), with amounts for the flight's distance and a link to the official page.",
    ],
  },
  {
    version: "2.74.0",
    date: "2026-12-23",
    title: "TripGuard drafts a plan B",
    pr: 62,
    changes: [
      "When a flight is cancelled, diverted, badly delayed or about to break a connection, TripGuard lists up to three later flights on the same route, and says which would clash with the rest of the trip or make you late for your hotel.",
      "Once the airline has moved you, tap “I’ve switched to this flight” and Tripboard updates the journey, closes the alert, tells the group and starts watching the new flight. Tripboard never books or changes tickets for you.",
    ],
  },
  {
    version: "2.73.0",
    date: "2026-12-23",
    title: "Import bookings from PDFs and calendar files",
    pr: 62,
    changes: [
      "Import now takes the PDF or calendar (.ics) file your airline, rail company or hotel sent, as well as pasted emails. You still check everything before it's added.",
    ],
  },
  {
    version: "2.72.0",
    date: "2026-12-23",
    title: "Forward booking emails to your trip",
    pr: 62,
    changes: [
      "Each trip can have its own forwarding address. Forward airline, rail, bus and hotel confirmations to it from the address you sign in with, and Tripboard reads them for you.",
      "Forwarded bookings wait under Import until someone on the trip reviews them, so nothing is added without a check. Calendar invites attached to the email are read too.",
      "Emails from people who aren't on the trip are ignored, and you can make a new address at any time to retire the old one.",
    ],
  },
  {
    version: "2.71.0",
    date: "2026-12-23",
    title: "TripGuard watches the weather and travel advice",
    pr: 62,
    changes: [
      "TripGuard checks the forecast for each city in the week before you arrive and warns about storms, strong winds, heavy rain or snow, and extreme heat or cold. In the US it also passes on official National Weather Service warnings.",
      "TripGuard checks Canadian and US government travel advice for each country on the trip and tells the group when either says to avoid non-essential travel or worse.",
      "The TripGuard panel lists the weather and travel advice it checks, next to your flights.",
    ],
  },
  {
    version: "2.70.0",
    date: "2026-12-23",
    title: "TripGuard alerts by email and notification",
    pr: 62,
    changes: [
      "When TripGuard spots a problem with a flight, everyone on the trip gets an email and a notification on the devices they turned on, once per problem.",
      "Choose in your account whether you get email, device notifications or both, and whether to hear about everything or only the serious problems.",
      "Tapping an alert opens the trip with TripGuard showing. On iPhone and iPad, add Tripboard to your Home Screen to get notifications.",
    ],
  },
  {
    version: "2.69.0",
    date: "2026-12-23",
    title: "TripGuard watches your flights",
    pr: 62,
    changes: [
      "TripGuard checks your flights from two weeks before departure, more often as the day gets closer, for delays, cancellations, diversions, gate changes and connections that get too tight.",
      "New problems show at the top of the trip, in the activity feed and under TripGuard, where you can dismiss them once they're handled.",
      "TripGuard shows what it watches and when it last checked each flight, and you can pause it for any flight.",
    ],
  },
  {
    version: "2.68.0",
    date: "2026-12-23",
    title: "Imports keep your booking reference",
    pr: 62,
    changes: [
      "Import from email now picks up the booking reference for each flight, train, bus and hotel, and shows it next to the journey as Ref.",
      "Each booking can now record who's travelling on it and whether TripGuard should watch it, ready for trip monitoring.",
    ],
  },
  {
    version: "2.67.1",
    date: "2026-12-23",
    title: "Faster, steadier Planning research",
    pr: 62,
    changes: [
      "Planning research now uses one AI planner instead of three, so it makes fewer model calls and can follow a coach result with a hotel search in the same pass.",
      "A timetable or place lookup that fails now tells the planner why, so it can try a different city or date instead of giving up.",
    ],
  },
  {
    version: "2.67.0",
    date: "2026-12-23",
    title: "See each person's budget, and plans that fit the group",
    pr: 62,
    changes: [
      "Group shows each traveller's share of the costs logged in Money, next to the budget they set, with a bar that turns red past it.",
      "Ask AI now spots when the trip runs past someone's dates, when someone's share passes or nears their budget, and when a day has more stops than the most relaxed traveller wanted.",
    ],
  },
  {
    version: "2.66.0",
    date: "2026-12-23",
    title: "Write down what the group decided",
    pr: 62,
    changes: [
      "Group now has a Decided together list. Add anything the group agreed, like \"No flights before 8am\" or \"Kyoto gets 3 nights\".",
      "When you ask Ask AI to revise the plan, it changes only what you asked about and keeps every decision and every chosen Pick one stop. If a request would break one, it asks first.",
      "Whoever added a decision, or the trip owner, can reopen it.",
    ],
  },
  {
    version: "2.65.0",
    date: "2026-12-23",
    title: "Vote on Pick one stops",
    pr: 62,
    changes: [
      "Give a thumbs-up to the options you like in a Pick one group. Hover to see who voted.",
      "The option with the most votes is marked Group favourite. Choosing is still one deliberate tap by anyone on the trip.",
      "Ask AI sees the votes and which option was chosen, so its suggestions follow the group's lean.",
    ],
  },
  {
    version: "2.64.0",
    date: "2026-12-23",
    title: "Share what you want from the trip",
    pr: 62,
    changes: [
      "Open Group on a trip to see who's coming and what each person wants: diet, interests, pace, budget, the dates they can travel, and any access needs.",
      "Fill in your own in under a minute. Tick the box to reuse them on your future trips.",
      "When you accept an invite, the trip opens on Group so you can add yours straight away.",
      "Ask AI now plans for the whole group and says when people's wishes pull in different directions.",
    ],
  },
  {
    version: "2.63.0",
    date: "2026-12-23",
    title: "The assistant checks its drafts",
    pr: 62,
    changes: [
      "Before you apply an Ask AI draft, it lists anything worth checking: a place on a day outside the trip, a place already planned for that day, or a cost in another currency.",
      "The assistant now notices journeys that overlap, tight connections, nights booked at two hotels and nights with no stay, and can point them out when you ask.",
    ],
  },
  {
    version: "2.62.0",
    date: "2026-12-23",
    title: "See your travel partners' changes sooner",
    pr: 62,
    changes: [
      "When someone else changes the trip, the refresh banner appears within a few seconds instead of up to 20.",
      "Adding a Planning path to the itinerary now counts as a change, so everyone on the trip sees it.",
    ],
  },
  {
    version: "2.61.0",
    date: "2026-12-22",
    title: "Choose which stops are on the route",
    pr: 61,
    changes: [
      "Mark a day stop Must do, Optional, or Pick one. Optional stops stay visible, and each Pick one group joins the route after you choose a stop.",
      "The day route, directions, printout, and calendar download use the same stops in the same order.",
      "Export calendar keeps flight times correct across time zones. Journeys with an unknown time zone appear as all-day reminders with their original local times.",
    ],
  },
  {
    version: "2.60.0",
    date: "2026-12-21",
    title: "Tripboard moved to Supabase",
    pr: 60,
    changes: [
      "Trips, places and accounts now live on Supabase. Everything came across, including your password and Google sign-in.",
      "You'll be asked to sign in once more after the move.",
      "Suspending and restoring someone's access from the admin page works again.",
      "If Google sign-in isn't set up, the sign-in page shows only email instead of a button that can't work.",
    ],
  },
  {
    version: "2.59.0",
    date: "2026-12-20",
    title: "Long coach and train journeys",
    changes: [
      "When you add a bus or train in Getting there, look up FlixBus, FlixTrain, or Greyhound between your cities.",
      "Pick a departure and the form fills in, including the day you arrive if the coach runs overnight.",
      "If nothing runs that day, you can search the next day that does. You can still type the journey yourself.",
    ],
  },
  {
    version: "2.58.0",
    date: "2026-12-19",
    title: "Coach and train timetables for Europe and North America",
    changes: [
      "When you plan a ride, choose Around this city, Europe, or North America.",
      "Europe looks up FlixBus and FlixTrain, and North America looks up Greyhound, from the Fernbus timetable between your trip’s cities. There are no fares.",
      "Rides around the city still use Google. The assistant is not asked to invent the schedule.",
    ],
  },
  {
    version: "2.57.0",
    date: "2026-12-19",
    title: "Flight arcs on the board and home page",
    changes: [
      "The home page shows a great-circle flight route after the place board, so getting there feels part of the trip story.",
      "Open Getting there on a trip to see your flights drawn as arcs on a map, and watch the same preview while you add airport codes.",
    ],
  },
  {
    version: "2.56.0",
    date: "2026-12-17",
    title: "A Hotels page for every trip",
    pr: 59,
    changes: [
      "Each trip has a Hotels tab for stays grouped by city, with dates, nights, room, guests, rating, full-stay price, cancellation time, and the source link.",
      "Planners can shortlist, plan, and compare stays. Selecting a stay never marks it booked.",
      "A hotels-only budget shows the combined cost of selected stays, leaving backups and unverified credits out, and swapping a backup updates the total.",
      "The Agenda lists check-in and check-out from the selected hotel records, so later edits update both views without rewriting the rest of the page.",
    ],
  },
  {
    version: "2.55.0",
    date: "2026-12-15",
    title: "Tighter place rows on the board",
    changes: [
      "Saved places use smaller photos and less space between the title, note, and date, so more of the list fits on screen.",
    ],
  },
  {
    version: "2.54.0",
    date: "2026-12-15",
    title: "Compare different ways to take a trip",
    pr: 57,
    changes: [
      "Planning chat can check transit, places and web sources alongside your saved itinerary and alternatives. You can review its sources or turn searches off.",
      "Leave the departure time blank to search all day. If the timetable has no match, check maps or flights for the same journey.",
      "Turn replies into draft paths. Eligible ChatGPT users running Tripboard locally can connect their plan from Ask AI.",
      "Open Planning to branch from any stop, compare dates and prices, and see where connections overlap.",
      "Look up buses and trains with Roadblind, search local transit and hotels, or ask AI to research several paths.",
      "Bring suggestions from your own AI chat or connect a compatible client to a single trip.",
      "Add a chosen path to your agenda and day notes while keeping the other options for later.",
    ],
  },
  {
    version: "2.53.0",
    date: "2026-11-25",
    title: "A clear notice when sign-in is down",
    pr: 56,
    changes: [
      "When sign-in is temporarily unavailable, the sign-in and sign-up pages now say so up front, explain that your trips are safe, and link to the status page, instead of letting you try and fail.",
      "Google and email sign-in errors now read plainly instead of a vague \"could not start\" or a billing message from our provider.",
      "If a page can't load, you now get a friendly page with a Try again button and a link to the status page.",
      "The status page now shows sign-in as down when our sign-in provider pauses the service, instead of reporting it as working.",
    ],
  },
  {
    version: "2.52.0",
    date: "2026-11-23",
    title: "Map pins that show what each place is",
    pr: 55,
    changes: [
      "Places on the map are now little stickers for their category: noodles for food, bubble tea for drinks, a camera for sights, a bag for shops, a bed for stays and a train for transit.",
      "The day order sits on a small tag on each sticker, and places that still need a day show a faded, dashed sticker with a question mark.",
      "The place you pick hops up and turns orange so it's easy to spot.",
    ],
  },
  {
    version: "2.51.0",
    date: "2026-11-21",
    title: "A welcome for new accounts and a new home screen",
    pr: 54,
    changes: [
      "New accounts start with a short welcome: pick where you're going, add dates or skip them, name the trip, and your board opens. A preview of the board fills in as you answer.",
      "A new board opens with a getting-started list: save the first place, invite your group, ask the assistant. Each step ticks itself off.",
      "Your trips page now opens with your next trip up front: a countdown, its places, days and people, and the one thing worth doing next.",
      "A row of totals shows your trips, places saved, destinations and travel mates.",
      "With no trips yet, the page lays out the three steps to get going and links to the demo trip.",
    ],
  },
  {
    version: "2.50.1",
    date: "2026-11-18",
    title: "ChatGPT keys work in the trip assistant",
    pr: 53,
    changes: [
      "The trip assistant now answers with your own ChatGPT key. Every GPT model was failing with \u201cChatGPT hit a snag\u201d.",
      "Chats sent with your ChatGPT key are no longer saved on your OpenAI account.",
    ],
  },
  {
    version: "2.50.0",
    date: "2026-11-12",
    title: "Visitor analytics on the admin Platform tab",
    pr: 52,
    changes: [
      "Tripboard now counts page views with Vercel Web Analytics, which uses no cookies and doesn't identify anyone. The privacy page says so.",
      "Admins get a \u201cWho\u2019s visiting\u201d card on the Platform tab: 30 days of page views and visitors, plus top pages, referrers, countries and devices.",
    ],
  },
  {
    version: "2.49.0",
    date: "2026-11-12",
    title: "Privacy policy and terms",
    pr: 50,
    changes: [
      "New privacy and terms pages explain what Tripboard stores, which services see it, and how to delete your data. Both are linked in the footer.",
    ],
  },
  {
    version: "2.48.0",
    date: "2026-11-12",
    title: "Add all of the assistant's picks, and a roomier board beside it",
    pr: 50,
    changes: [
      "When the trip assistant suggests several places, an \u201cAdd all\u201d button under the list saves every one of them in a single tap.",
      "Places you already added or saved are skipped, so the button only adds the rest.",
      "With the assistant open on a computer, it now runs the full height of the window and the top bar makes room for it instead of sitting over it.",
      "The map keeps more of the screen while you chat, and the place list switches to tighter rows with smaller photos so you still see plenty of stops.",
    ],
  },
  {
    version: "2.47.0",
    date: "2026-11-09",
    title: "Use your own ChatGPT, Claude or Gemini key",
    pr: 49,
    changes: [
      "Add your own OpenAI, Anthropic or Google API key on your account page. Keys are checked, encrypted, and never shown again.",
      "Switch between the free models and each provider’s models right from the trip assistant, even halfway through a chat.",
      "Replies from your own key are billed to that provider, and you can remove a key at any time.",
    ],
  },
  {
    version: "2.46.0",
    date: "2026-11-05",
    title: "Transit and time zone quotas in admin",
    pr: 48,
    changes: [
      "The admin Platform tab shows today’s Routes and Time Zone use next to Places, in one Daily quotas card.",
      "Any Google API without a daily cap is marked in red, so runaway spend is easy to spot.",
      "Routes and Time Zone appear by name in the Google API traffic table.",
    ],
  },
  {
    version: "2.45.0",
    date: "2026-11-05",
    title: "Transit options in the day planner",
    pr: 47,
    changes: [
      "When you plan a ride between two stops, tap “Find transit options” to see up to three routes with lines, transfers, walking time and fare.",
      "Times follow your trip day and departure time, so you see the timetable for when you’ll actually be there.",
      "Pick a route to fill in the ride’s departure time and a short note like “A → L · 32 min”.",
    ],
  },
  {
    version: "2.44.1",
    date: "2026-11-05",
    title: "Tidier setup notes",
    pr: 46,
    changes: [
      "The uptime and deployment setup hints on the status and admin pages point to the new guide at docs/gcp-integration.md.",
    ],
  },
  {
    version: "2.44.0",
    date: "2026-11-04",
    title: "A simpler home page",
    pr: 45,
    changes: [
      "The home page is shorter: one headline, the example board, and six things Tripboard does.",
      "Open the demo trip right from the top of the home page.",
      "The header links to Features, the demo trip and the changelog from every page.",
    ],
  },
  {
    version: "2.43.0",
    date: "2026-11-04",
    title: "A status page",
    pr: 43,
    changes: [
      "See whether Tripboard and the services it uses are up at /status, linked from the footer.",
      "The status page shows 30 days of uptime, checked from several regions.",
      "Admins get a Status tab with live checks, response times, and the reason when something is down.",
      "Admins get a Platform tab that charts Google API traffic, today's Places quota, uptime, Vercel deploys and database size in one place.",
      "The admin area only opens for the administrator's verified account. Everyone else gets a page-not-found.",
    ],
  },
  {
    version: "2.42.0",
    date: "2026-11-03",
    title: "AI picks on the map, a resizable split, and a better Agenda",
    pr: 42,
    changes: [
      "Places the trip assistant suggests now show on the map as lettered pins, with an Add button right on the pin.",
      "Each suggestion card has a Map button and shows how far it is from your hotel.",
      "The assistant searches near where you're staying each day and knows which days are still empty.",
      "Drag the divider between the map and the list to resize them. Double-click it to reset.",
      "City stop tabs are gone. Every place belongs to the whole trip, and Add a place has a simple Near box instead.",
      "The Agenda has Read and Edit modes, checklists you can tick, headings, and pasted links that turn into tidy chips.",
      "Start an empty Agenda from your trip's flights and hotels in one tap.",
      "The Day plan is calmer: one card holds the day, weather, notes, and Add to day, and the category pills become a small filter.",
      "The trip summary above the board is only clickable on its text, not across the empty space.",
      "AI pick popups on the map are laid out properly, and distances only show when the hotel is nearby.",
      "The assistant's header lines up with the trip bar, and the tabs no longer squash when it's open.",
      "Assistant chats are saved by default. Turn it off any time on your account page.",
      "Paste an itinerary, booking emails or costs into the assistant and it drafts them into your day plan, day notes, agenda and Money. Tick what you want and tap Apply.",
      "Money and Agenda edits no longer disappear when you switch tabs and come back.",
      "Day plan stops are simpler to read: a number, a small photo, the name, and one line with the category, area and opening hours.",
      "Category filter and day picker use proper menus instead of the browser's.",
      "A day's notes show in its day card as soon as you open it, instead of hiding behind a toggle.",
      "Version number in the footer and this changelog.",
    ],
  },
  { version: "2.41.0", date: "2026-10-29", title: "Tidy the day plan rows", pr: 41, changes: ["Commutes, stops, and the hotel line up in the day plan, with slimmer commute rows and smaller place names."] },
  { version: "2.40.0", date: "2026-10-29", title: "Activity log and a refresh prompt", pr: 40, changes: ["See who changed what on a trip.", "Get a prompt to refresh when someone else edits the trip you have open."] },
  { version: "2.39.0", date: "2026-10-29", title: "Weather and opening hours", pr: 39, changes: ["Each day shows its forecast, or the recorded weather for past days.", "Each stop says whether it's open when you plan to be there."] },
  { version: "2.38.0", date: "2026-10-29", title: "Add to calendar and a printable itinerary", pr: 38, changes: ["Download the trip as an .ics file for Google, Apple, or Outlook calendars.", "Print or save the itinerary as a PDF."] },
  { version: "2.37.0", date: "2026-10-29", title: "Money upgrades", pr: 37, changes: ["Mark a payback as paid, with undo.", "Log costs in any currency.", "Fill expenses from the trip's flights and hotels."] },
  { version: "2.36.0", date: "2026-10-29", title: "Import bookings from email", pr: 36, changes: ["Paste a confirmation email to add flights, trains, buses, and hotels."] },
  { version: "2.35.0", date: "2026-10-29", title: "CI and a safer local setup", pr: 35, changes: ["Typecheck, lint, and tests run on every pull request.", "A warning shows when the database is behind the app."] },
  { version: "2.34.0", date: "2026-10-29", title: "Readable save errors", pr: 34, changes: ["When a save fails you see the real reason instead of a minified React error."] },
  { version: "2.33.0", date: "2026-10-29", title: "Money tab", pr: 33, changes: ["Split trip costs between any number of people and see who owes whom.", "The selected place filter is easier to see."] },
  { version: "2.32.0", date: "2026-10-29", title: "A more compact workspace", pr: 32, changes: ["Getting there folds into one row so the day plan gets more room."] },
  { version: "2.31.0", date: "2026-10-29", title: "Hotel stays fill in their own days", pr: 31, changes: ["New hotel stays pre-select their days from the city's dates or your flights.", "Lighter flight form hints."] },
  { version: "2.30.0", date: "2026-10-28", title: "Saved assistant chats", pr: 30, changes: ["Keep assistant conversations on your account.", "See AI usage on the account page."] },
  { version: "2.29.0", date: "2026-10-28", title: "Trip assistant", pr: 29, changes: ["Ask AI reads your trip, finds real places, and suggests them as cards you add with one tap."] },
  { version: "1.28.0", date: "2026-10-25", title: "Flights, trains, and buses", pr: 28, changes: ["A Getting there board at the top of every trip.", "Trains and buses are saved alongside flights."] },
  { version: "1.27.0", date: "2026-09-27", title: "Fix reordering new day places", pr: 27, changes: ["Reordering a place that was still saving no longer fails."] },
  { version: "1.26.0", date: "2026-09-26", title: "Commute blocks on a phone", pr: 26, changes: ["The ride between two stops is its own block on small screens."] },
  { version: "1.25.0", date: "2026-09-25", title: "Current trip first", pr: 25, changes: ["The trip happening today sits at the top of a tighter list, marked Now."] },
  { version: "1.24.0", date: "2026-09-25", title: "A place on more than one day", pr: 24, changes: ["Save the same place on several days."] },
  { version: "1.23.0", date: "2026-09-25", title: "Transit between place rows", pr: 23, changes: ["Each transit ride sits in the gap between its two stops."] },
  { version: "1.22.0", date: "2026-09-25", title: "Steadier place menu", pr: 22, changes: ["Move earlier and Move later keep the place menu open."] },
  { version: "1.21.0", date: "2026-09-25", title: "Transit between stops", pr: 21, changes: ["Plan a ride right in the gap between two stops."] },
  { version: "1.20.0", date: "2026-09-25", title: "Transit rides on a day", pr: 20, changes: ["Save a transit ride between places or from the hotel, with a time and note."] },
  { version: "1.19.0", date: "2026-09-08", title: "Simpler new-trip intro", pr: 19, changes: ["The new-trip screen is just the headline over the photo."] },
  { version: "1.18.0", date: "2026-09-08", title: "Delete from the trips list", pr: 18, changes: ["Delete a trip without opening it.", "The landscape photo backs the new-trip screen."] },
  { version: "1.17.0", date: "2026-09-08", title: "Signed-in header", pr: 17, changes: ["The home page header links back to your trips when you're signed in."] },
  { version: "1.16.0", date: "2026-09-08", title: "Trip details and deletion", pr: 16, changes: ["Owners can delete a trip from its details.", "Country flags render properly."] },
  { version: "1.15.0", date: "2026-09-08", title: "New home page", pr: 15, changes: ["A full scrolling landing page.", "The example trip moved to New York."] },
  { version: "1.14.0", date: "2026-09-07", title: "Admin control tower", pr: 14, changes: ["Admins can manage people and trips, with an audit log."] },
  { version: "1.13.0", date: "2026-09-07", title: "Warmer look and account menu", pr: 13, changes: ["A warmer paper look.", "Your avatar opens a menu for trips, account, and sign out.", "Trip cards show country flags."] },
  { version: "1.12.0", date: "2026-09-03", title: "Shared trip agenda", pr: 12, changes: ["An Agenda tab with a trip brief, dated notes, and checklist items."] },
  { version: "1.11.0", date: "2026-09-02", title: "Invites survive sign-in", pr: 11, changes: ["Opening an invite and signing in now lands you on the trip."] },
  { version: "1.10.0", date: "2026-09-02", title: "Landing page on a real map", pr: 10, changes: ["The home page board is a real map."] },
  { version: "1.9.0", date: "2026-09-02", title: "Invite links", pr: 9, changes: ["Owners can send email invites and share links that expire after 7 days."] },
  { version: "1.8.0", date: "2026-09-02", title: "Cleaner day plan", pr: 8, changes: ["A timeline layout for each day, with photos and notes."] },
  { version: "1.7.0", date: "2026-09-02", title: "Multi-city day-by-day planning", pr: 7, changes: ["Plan trips day by day with saved places and notes."] },
];

export const APP_VERSION = CHANGELOG[0].version;
