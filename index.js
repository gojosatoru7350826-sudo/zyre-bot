const { Client, GatewayIntentBits, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, REST, Routes } = require('discord.js');
const express = require('express');
const fs = require('fs');
const config = require('./config');
const { commands, fullBadWords, shortExact } = require('./commands');
const { handleInteraction } = require('./handlers');

const app = express();
const PORT = process.env.PORT || 3000;
app.get('/', (req, res) => res.send('Zyre Pro Security Bot is online!'));
app.listen(PORT, '0.0.0.0', () => console.log(`HTTP server listening on ${PORT}`));

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

const DB_FILE = './zyre.json';
const loadDB = () => (fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : {});
const saveDB = (d) => fs.writeFileSync(DB_FILE, JSON.stringify(d, null, 2));
const getCfg = (db, gid) => {
  if (!db[gid]) db[gid] = { badWords: new Array(), whitelistChannels: new Array(), logChannel: null, automodChannel: null, strikes: {}, warnings: {}, automod: { antiBadWords: true, antiSpam: true, antiInvite: true, antiLinks: false, antiCaps: true, autoDelete: false } };
  if (!db[gid].warnings) db[gid].warnings = {};
  if (!db[gid].strikes) db[gid].strikes = {};
  if (!db[gid].whitelistChannels) db[gid].whitelistChannels = new Array();
  if (!db[gid].automod) db[gid].automod = { antiBadWords: true, antiSpam: true, antiInvite: true, antiLinks: false, antiCaps: true, autoDelete: false };
  if (db[gid].automod.antiBadWords === undefined) db[gid].automod.antiBadWords = true;
  return db[gid];
};

const snipes = new Map();
const spamMap = new Map();

async function triggerViolation(message, db, cfg, label, badWordHit = null) {
  const autoDelete = Boolean(cfg.automod.autoDelete);
  cfg.strikes[message.author.id] = (cfg.strikes[message.author.id] || 0) + 1;
  const count = cfg.strikes[message.author.id];
  if (!cfg.warnings[message.author.id]) cfg.warnings[message.author.id] = new Array();
  cfg.warnings[message.author.id].push({ reason: `Auto-Mod: ${label}`, mod: 'Zyre Auto-Mod', date: new Date().toLocaleDateString() });
  saveDB(db);

  const chatLabel = badWordHit ? `Bad Language (||\`${badWordHit}\`||)` : label;
  if (autoDelete) await message.delete().catch(() => {});

  if (count >= 3 && message.member?.moderatable) {
    await message.member.timeout(5 * 60 * 1000, `Auto-Mod: 3 strikes (${label})`).catch(() => {});
    cfg.strikes[message.author.id] = 0;
    saveDB(db);
    await message.channel.send(`🔇 **Warning (3/3), ${message.author}** has been timed out for **5 minutes** for repeated bad language! (${chatLabel})`).catch(() => {});
  } else if (count === 2) {
    const text = `⚠️ **Warning (2/3), ${message.author}!**\nStop using bad words (${chatLabel}) or you will get a **5-minute timeout**!`;
    autoDelete ? await message.channel.send(text).catch(() => {}) : await message.reply(text).catch(() => {});
  } else {
    const text = `⚠️ **Warning (1/3), ${message.author}!**\nAvoid **${chatLabel}**. Flagged for staff review.`;
    autoDelete ? await message.channel.send(text).catch(() => {}) : await message.reply(text).catch(() => {});
  }
  const flagCh = message.guild.channels.cache.get(cfg.automodChannel || cfg.logChannel);
  if (!flagCh) return;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setEmoji('↗️').setLabel('Jump').setStyle(ButtonStyle.Link).setURL(message.url),
    new ButtonBuilder().setCustomId(`mod_del_${message.channel.id}_${message.id}`).setEmoji('🗑️').setLabel('Delete').setStyle(ButtonStyle.Secondary).setDisabled(autoDelete),
    new ButtonBuilder().setCustomId(`mod_to_${message.author.id}`).setEmoji('🔇').setLabel('Timeout 10m').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`mod_kick_${message.author.id}`).setEmoji('👢').setLabel('Kick').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`mod_ban_${message.author.id}`).setEmoji('🔨').setLabel('Ban').setStyle(ButtonStyle.Danger)
  );
  const codeFence = '\x60\x60\x60';
  flagCh.send({
    embeds: [{
      title: `🚩 Flagged: ${label} (Strike ${count}/3)`,
      description: `**User:** ${message.author} (${message.author.username})\n**Channel:** ${message.channel}\n**Action:** ${count >= 3 ? 'Strike 3/3 — Auto-timed out for 5m' : `Strike ${count}/3 — Staff review`}\n**Message:**\n${codeFence}\n${message.content.slice(0, 900)}\n${codeFence}`,
      footer: { text: 'TBZ | Zyre • Staff Flag System' },
      color: count >= 3 ? 0xE74C3C : 0xF1C40F,
      timestamp: new Date().toISOString(),
    }],
    components: [row],
  }).catch(() => {});
}

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  const rest = new REST({ version: '10' }).setToken(config.TOKEN);
  await rest.put(Routes.applicationCommands(client.user.id), { body: commands.map((c) => c.toJSON()) });
  console.log('Zyre 29 slash commands registered!');
});

client.on('messageDelete', (m) => {
  if (m.guild && !m.author?.bot && m.content) snipes.set(m.channel.id, { content: m.content, author: m.author.tag, avatar: m.author.displayAvatarURL(), time: Date.now() });
});

client.on('messageCreate', async (message) => {
  if (!message.guild || message.author.bot || message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return;
  const db = loadDB();
  const cfg = getCfg(db, message.guild.id);
  if (cfg.whitelistChannels.includes(message.channel.id)) return;

  if (cfg.automod.antiBadWords !== false) {
    const lower = message.content.toLowerCase();
    const words = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    const norm = lower.replace(/[@4]/g, 'a').replace(/3/g, 'e').replace(/[!1|]/g, 'i').replace(/0/g, 'o').replace(/[$5]/g, 's').replace(/[7+]/g, 't').replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');

    const hit = [...cfg.badWords, ...fullBadWords].find((w) => {
      const wl = w.toLowerCase();
      const cleanW = wl.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
      return shortExact.includes(wl) ? words.includes(wl) : lower.includes(wl) || (cleanW.length >= 4 && norm.includes(cleanW));
    });
    if (hit) return triggerViolation(message, db, cfg, `Bad Language (${hit})`, hit);
  }

  if (cfg.automod.antiInvite && /(discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\/[a-z0-9-]+/i.test(message.content)) return triggerViolation(message, db, cfg, 'Discord Server Invite');
  if (cfg.automod.antiLinks && /https?:\/\/[^\s]+/i.test(message.content)) return triggerViolation(message, db, cfg, 'External Link');
  const letters = message.content.replace(/[^a-zA-Z]/g, '');
  if (cfg.automod.antiCaps && letters.length >= 10 && letters.replace(/[^A-Z]/g, '').length / letters.length >= 0.75) return triggerViolation(message, db, cfg, 'Excessive Caps');
  if (cfg.automod.antiSpam) {
    const now = Date.now();
    const key = `${message.guild.id}-${message.author.id}`;
    const recent = (spamMap.get(key) || new Array()).filter((t) => now - t < 5000);
    recent.push(now);
    spamMap.set(key, recent);
    if (recent.length >= 5) { spamMap.delete(key); return triggerViolation(message, db, cfg, 'Message Spamming'); }
  }
});

client.on('interactionCreate', (interaction) => handleInteraction(interaction, loadDB, saveDB, getCfg, snipes));
client.on('error', (err) => console.error('DISCORD CLIENT ERROR:', err));
client.login(config.TOKEN).catch((err) => console.error('DISCORD LOGIN FAILED:', err));
