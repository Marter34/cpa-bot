const {
    Client,
    GatewayIntentBits,
    Partials,
    EmbedBuilder,
    PermissionsBitField,
    ActivityType
} = require("discord.js");

const express = require("express");
const fs = require("fs");

const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Web server online.");
});

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessages
    ],

    partials: [
        Partials.Channel
    ]
});

const PREFIX = "!";

/* =========================
   ROLE IDs
   ========================= */

const HEAD_OFFICER_ROLE_ID =
    "1554986440302133268";

const STAFF_ROLE_ID =
    "1554986440302133268";

const EDITOR_ROLE_ID =
    "1554994344560164865";

/* =========================
   DATA FILES
   ========================= */

const MAP_FILE =
    "./mapData.json";

const ARMY_FILE =
    "./armyData.json";

/* =========================
   BOT INVITE
   ========================= */

const INVITE_LINK =
    "https://discord.gg/dy26j5aqvA";

/* =========================
   REPORT SYSTEM
   ========================= */

let reportSessions = {};

/* =========================
   STARTUP MESSAGE
   ========================= */

console.log(
    "================================"
);

console.log(
    "      CP 24/7 BOT STARTING"
);

console.log(
    "================================"
const SERVERS = [
    "Frosty Falls",
    "Penguin Peak",
    "Icy Isles",
    "Snowdrift",
    "Polar Pines",
    "Crystal Cove",
    "Frostbite Bay",
    "Winterwood",
    "Glacier Grove",
    "Arctic Breeze",
    "Snowcap",
    "Frozen Fjord",
    "Chill Valley",
    "Icicle Isle",
    "Blizzard Bay",
    "Frostfall",
    "Penguin Pines",
    "Snowy Summit",
    "Arctic Harbor",
    "Crystal Glacier",
    "Winter Wave",
    "Frosty Harbor",
    "Icebound",
    "Snowstorm",
    "Polar Point"
];

let mapData = {};

if (fs.existsSync(MAP_FILE)) {
    try {
        mapData = JSON.parse(
            fs.readFileSync(MAP_FILE, "utf8")
        );
    } catch {
        mapData = {};
    }
}

for (const server of SERVERS) {
    if (!mapData[server]) {
        mapData[server] = "Freeland";
    }
}

function saveMap() {
    fs.writeFileSync(
        MAP_FILE,
        JSON.stringify(mapData, null, 2)
    );
}

function findServer(name) {
    if (!name) return null;

    return SERVERS.find(
        s =>
            s.toLowerCase() ===
            name.trim().toLowerCase()
    );
}

saveMap();
let armies=fs.existsSync(ARMY_FILE)
?JSON.parse(fs.readFileSync(ARMY_FILE))
:{};

function saveArmies(){
 fs.writeFileSync(
  ARMY_FILE,
  JSON.stringify(armies,null,2)
 );
}

function findArmy(n){
 return Object.keys(armies).find(
  a=>a.toLowerCase()==n.toLowerCase()
 );
}

function addPoints(n,p){
 let a=findArmy(n);
 if(!a)return false;
 armies[a].points=(armies[a].points||1000)+p;
 saveArmies();
 return true;
}

for(let a in armies){
 if(a!=="_system")
  armies[a].points??=1000;
}
const SCORE={
 win:10,loss:-5,tie:3,
 part:10,twin:30,runner:15,
 invasion:15,defense:10,
 noshow:-10,rule:-15,fake:-25
};

function points(type,result){
 if(type==="battle")return SCORE[result]??0;

 if(type==="tournament")
  return SCORE.part+
   (result==="win"?SCORE.twin:
   result==="runner"?SCORE.runner:0);

 if(type==="invasion")return SCORE.invasion;
 if(type==="defense")return SCORE.defense;
 if(type==="noshow")return SCORE.noshow;
 if(type==="rule")return SCORE.rule;
 if(type==="fake")return SCORE.fake;

 return 0;
}

function award(army,type,result){
 let p=points(type,result);
 if(!p)return false;
 return addPoints(army,p);
}
function award(army,type,result){
 let p=points(type,result);
 if(!p)return false;
 return addPoints(army,p);
}
function parseReport(text){
 let lines=text.split("\n").map(x=>x.trim()).filter(Boolean);
 let events=[],cur=null;

 for(let x of lines){
  if(/^\d+\./.test(x)){
   if(cur)events.push(cur);
   cur={name:x.replace(/^\d+\.\s*/,""),text:[]};
  }else if(cur)cur.text.push(x);
 }
 if(cur)events.push(cur);

 return events.map(e=>({
  name:e.name,
  text:e.text.join("\n")
 }));
}

function reportHelp(){
 return "Send your normal weekly reports. I will read the numbered events and ask what type each event was.";
}
client.on("messageCreate",async m=>{
 if(m.author.bot)return;

 if(!m.guild&&m.content.toLowerCase()==="!report"){
  reportSessions[m.author.id]={
   step:"report"
  };

  return m.author.send(
   "📋 Send your weekly report now.\n"+
   "Paste it exactly like you normally do."
  );
 }

 if(!m.guild&&reportSessions[m.author.id]){
  let s=reportSessions[m.author.id];

  if(s.step==="report"){
   s.events=parseReport(m.content);

   if(!s.events.length)
    return m.author.send(
     "❌ I couldn't find any numbered events. "+
     "Please send the report again."
    );

   s.index=0;
   s.step="type";

   return m.author.send(
    `Event 1: **${s.events[0].name}**\n`+
    "Type: battle, tournament, invasion, defense, "+
    "noshow, rule, or fake"
   );
  }
 }
});
client.on("messageCreate",async m=>{
 if(m.author.bot||m.guild)return;

 let s=reportSessions[m.author.id];
 if(!s||s.step!=="type")return;

 let t=m.content.toLowerCase().trim();
 let types=["battle","tournament","invasion","defense","noshow","rule","fake"];

 if(!types.includes(t))
  return m.author.send(
   "❌ Use: battle, tournament, invasion, defense, noshow, rule, or fake."
  );

 s.type=t;

 if(t==="battle"){
  s.step="result";
  return m.author.send(
   "Battle result? **win, loss, or tie**"
  );
 }

 await finishEvent(m,s,t,null);
});

async function finishEvent(m,s,type,result){
 let e=s.events[s.index];
 let army=e.text.match(/#?\s*([A-Za-z0-9 _-]+)\s*$/)?.[1];

 if(!army||!findArmy(army))
  return m.author.send(
   "⚠️ I couldn't find the army name. "+
   "Make sure the army is registered."
  );

 award(army,type,result);

 s.index++;

 if(s.index>=s.events.length){
  delete reportSessions[m.author.id];
  return m.author.send("✅ Report processed!");
 }

 s.step="type";
 await m.author.send(
  `Event ${s.index+1}: **${s.events[s.index].name}**\n`+
  "Type: battle, tournament, invasion, defense, noshow, rule, or fake"
 );
}
client.on("messageCreate",async m=>{
 if(m.author.bot||!m.guild||!m.content.startsWith("!"))return;
 let [c,...a]=m.content.slice(1).split(" ");c=c.toLowerCase();

 if(c=="help")return m.reply(
  "`!report` `!rules` `!map` `!armies` `!top10`\n"+
  "`!lastmonth` `!promote` `!demote` `!news`\n"+
  "`!army` `!land` `!battle` `!invasion`"
 );

 if(c=="rules")return m.reply(
  "**📜 RULES**\nRespect others. No cheating, spam, harassment, "+
  "fake attendance, or exploiting."
 );

 if(c=="map")return m.reply(
  SERVERS.map(s=>`**${s}** — ${mapData[s]}`).join("\n")
 );

 if(c=="armies")return m.reply(
  Object.keys(armies).filter(x=>x!="_system")
  .map(x=>`**${x}** — ${armies[x].points}`).join("\n")||
  "No armies registered."
 );

 if(c=="top10"){
  let x=Object.keys(armies).filter(x=>x!="_system")
   .sort((a,b)=>armies[b].points-armies[a].points).slice(0,10);
  return m.reply(x.map((n,i)=>
   `**${i+1}. ${n}** — ${armies[n].points}`
  ).join("\n")||"No scores.");
 }
});
setInterval(()=>{
 let x=[
  "🎃 Halloween is coming!",
  "🟢 Join CP 24/7 now!",
  INVITE_LINK
 ];
 client.user.setActivity(
  x[Math.floor(Date.now()/30000)%x.length],
  {type:ActivityType.Playing}
 );
},30000);

client.once("ready",()=>{
 console.log(`Logged in as ${client.user.tag}`);
});

client.login(process.env.TOKEN);