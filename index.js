const { Client, GatewayIntentBits, PermissionFlagsBits, ChannelType, REST, Routes } = require('discord.js');
const express = require('express');
const fs = require('fs');
const config = require('./config');
const { commands, fullBadWords, shortExact } = require('./commands');

const app = express();
const PORT = process.env.PORT || 3000;
app.get('/', (req, res) => res.send('Zyre Pro Security Bot is online!'));
app.listen(PORT, '0.0.0.0', () => console.log(`HTTP server listening on ${PORT}`));

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const DB_FILE = './zyre.json';
const loadDB = () => (fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : {});
const saveDB = (d) => fs.writeFileSync(DB_FILE, JSON.stringify(d, null, 2));
const getCfg = (db, gid) => {
  if (!db[gid]) db[gid] = { badWords: [], logChannel: null, strikes: {}, warnings: {}, automod: { antiSpam: true, antiInvite: true, antiLinks: false, antiCaps: false } };
  if (!db[gid].warnings) db[gid].warnings = {};
  if (!db[gid].strikes) db[gid].strikes = {};
  if (!db[gid].automod) db[gid].automod = { antiSpam: true, antiInvite: true, antiLinks: false, antiCaps: false };
  return db[gid];
};

const snipes = new Map();
const spamMap = new Map();

const sendLog = (guild, cfg, text) => {
  if (!cfg.logChannel) return;
  guild.channels.cache.get(cfg.logChannel)?.send({
    embeds: [{ description: text, color: 0xE67E22, timestamp: new Date().toISOString() }],
  }).catch(() => {});
};

async function triggerViolation(message, db, cfg, label) {
  await message.delete().catch(() => {});
  cfg.strikes[message.author.id] = (cfg.strikes[message.author.id] || 0) + 1;
  const count = cfg.strikes[message.author.id];
  if (!cfg.warnings[message.author.id]) cfg.warnings[message.author.id] = [];
  cfg.warnings[message.author.id].push({
    reason: `Auto-Mod: ${label}`,
    mod: 'Zyre Auto-Mod',
    date: new Date().toLocaleDateString(),
  });
  saveDB(db);

  message.author.send(`⚠️ Your message in **${message.guild.name}** was removed for **${label}**.`).catch(() => {});
  sendLog(message.guild, cfg, `🛡️ **Auto-Mod** | ${message.author} triggered **${label}** in ${message.channel} • Strike **${count}/3**`);

  let note = `⚠️ ${message.author}, ${label} is not allowed! (Strike ${count}/3)`;
  if (count >= 3 && message.member?.moderatable) {
    await message.member.timeout(5 * 60 * 1000, `Auto-Mod: 3 strikes (${label})`).catch(() => {});
    cfg.strikes[message.author.id] = 0;
    saveDB(db);
    note = `🔇 ${message.author} has been timed out for **5 minutes** for repeated Auto-Mod violations.`;
    sendLog(message.guild, cfg, `🔇 **Auto-Timeout** | ${message.author} timed out for **5m** (3/3 Auto-Mod strikes)`);
  }

  const warnMsg = await message.channel.send(note).catch(() => null);
  if (warnMsg) setTimeout(() => warnMsg.delete().catch(() => {}), 6000);
}

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  try {
    const rest = new REST({ version: '10' }).setToken(config.TOKEN);
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands.map((c) => c.toJSON()) });
    console.log('Zyre 25 slash commands registered!');
  } catch (err) {
    console.error('Slash command registration failed:', err);
  }
});

client.on('messageDelete', (message) => {
  if (!message.guild || message.author?.bot || !message.content) return;
  snipes.set(message.channel.id, {
    content: message.content,
    author: message.author.tag,
    avatar: message.author.displayAvatarURL(),
    time: Date.now(),
  });
});

client.on('messageCreate', async (message) => {
  if (!message.guild || message.author.bot) return;
  if (message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return;

  const db = loadDB();
  const cfg = getCfg(db, message.guild.id);
  const lower = message.content.toLowerCase();

  // 1. Bad Words + Phonetic/Leetspeak Bypass Check
  const words = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const norm = lower
    .replace(/[@4]/g, 'a').replace(/[3]/g, 'e').replace(/[!1|]/g, 'i')
    .replace(/[0]/g, 'o').replace(/[$5]/g, 's').replace(/[7+]/g, 't')
    .replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');

  const hit = [...cfg.badWords, ...fullBadWords].find((w) => {
    const wl = w.toLowerCase();
    const cleanW = wl.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
    if (shortExact.includes(wl)) return words.includes(wl);
    return lower.includes(wl) || (cleanW.length >= 4 && norm.includes(cleanW));
  });
  if (hit) return triggerViolation(message, db, cfg, `Bad Language (${hit})`);

  // 2. Anti-Invite
  if (cfg.automod.antiInvite && /(discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\/[a-z0-9-]+/i.test(message.content)) {
    return triggerViolation(message, db, cfg, 'Discord Server Invite');
  }

  // 3. Anti-Links
  if (cfg.automod.antiLinks && /https?:\/\/[^\s]+/i.test(message.content)) {
    return triggerViolation(message, db, cfg, 'External Link');
  }

  // 4. Anti-Caps
  const letters = message.content.replace(/[^a-zA-Z]/g, '');
  if (cfg.automod.antiCaps && letters.length >= 10) {
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length >= 0.75) return triggerViolation(message, db, cfg, 'Excessive Caps');
  }

  // 5. Anti-Spam (5+ messages within 5 seconds)
  if (cfg.automod.antiSpam) {
    const now = Date.now();
    const key = `${message.guild.id}-${message.author.id}`;
    const recent = (spamMap.get(key) || []).filter((t) => now - t < 5000);
    recent.push(now);
    spamMap.set(key, recent);
    if (recent.length >= 5) {
      spamMap.delete(key);
      return triggerViolation(message, db, cfg, 'Message Spamming');
    }
  }
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || !interaction.guild) return;
  const { commandName, guild, user } = interaction;
  const db = loadDB();
  const cfg = getCfg(db, guild.id);

  if (commandName === 'warn') {
    await interaction.deferReply();
    const target = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason');

    if (!cfg.warnings[target.id]) cfg.warnings[target.id] = [];
    cfg.warnings[target.id].push({ reason, mod: user.tag, date: new Date().toLocaleDateString() });
    saveDB(db);

    const dmSent = await target.send({
      embeds: [{
        title: `⚠️ Warning from ${guild.name}`,
        description: 'You have received a warning from the moderation team.',
        fields: [
          { name: 'Reason', value: reason },
          { name: 'Moderator', value: user.tag, inline: true },
        ],
        color: 0xE67E22,
      }],
    }).then(() => true).catch(() => false);

    sendLog(guild, cfg, `⚠️ **Warn** | ${target} warned by ${user} — *${reason}*`);
    return interaction.editReply(`⚠️ **${target.tag}** has been warned — *${reason}* ${dmSent ? '📩 *(DM sent)*' : '*(DMs closed)*'}`);
  }

  if (commandName === 'warnings') {
    const target = interaction.options.getUser('user');
    const list = cfg.warnings[target.id] || [];
    if (!list.length) return interaction.reply({ content: `✅ **${target.tag}** has no saved warnings.`, ephemeral: true });
    const lines = list.map((w, i) => `**${i + 1}.** *${w.reason}* — by **${w.mod}** (${w.date})`).join('\n');
    return interaction.reply({
      embeds: [{ title: `📋 Warning History for ${target.tag}`, description: lines.slice(0, 4000), color: 0xE67E22 }],
      ephemeral: true,
    });
  }

  if (commandName === 'delwarn') {
    const target = interaction.options.getUser('user');
    const num = interaction.options.getInteger('number');
    const list = cfg.warnings[target.id] || [];
    if (!list[num - 1]) return interaction.reply({ content: `❌ Warning #${num} not found for **${target.tag}**.`, ephemeral: true });
    const [removed] = list.splice(num - 1, 1);
    saveDB(db);
    sendLog(guild, cfg, `🗑️ **Delete Warn** | Removed warning #${num} (*${removed.reason}*) from ${target} by ${user}`);
    return interaction.reply({ content: `🗑️ Removed warning #${num} (*${removed.reason}*) from **${target.tag}**.`, ephemeral: true });
  }

  if (commandName === 'clearwarns') {
    const target = interaction.options.getUser('user');
    delete cfg.warnings[target.id];
    saveDB(db);
    sendLog(guild, cfg, `🧹 **Clear Warns** | ${target}'s warning history cleared by ${user}`);
    return interaction.reply({ content: `🧹 Cleared all warnings for **${target.tag}**.`, ephemeral: true });
  }

  if (commandName === 'resetstrikes') {
    const target = interaction.options.getUser('user');
    delete cfg.strikes[target.id];
    saveDB(db);
    return interaction.reply({ content: `🔄 Reset Auto-Mod strikes for **${target.tag}**.`, ephemeral: true });
  }

  if (commandName === 'mute') {
    const target = interaction.options.getMember('user');
    const mins = interaction.options.getInteger('minutes');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    if (!target?.moderatable) return interaction.reply({ content: '❌ Cannot mute this user (check role hierarchy).', ephemeral: true });
    await target.timeout(mins * 60 * 1000, reason);
    sendLog(guild, cfg, `🔇 **Mute** | ${target} muted for **${mins}m** by ${user} — *${reason}*`);
    return interaction.reply(`🔇 **${target.user.tag}** muted for **${mins}m** — *${reason}*`);
  }

  if (commandName === 'unmute') {
    const target = interaction.options.getMember('user');
    if (!target?.moderatable) return interaction.reply({ content: '❌ Cannot unmute this user.', ephemeral: true });
    await target.timeout(null);
    sendLog(guild, cfg, `🔊 **Unmute** | ${target} unmuted by ${user}`);
    return interaction.reply(`🔊 **${target.user.tag}** has been unmuted.`);
  }

