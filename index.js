const { Client, GatewayIntentBits, PermissionFlagsBits, REST, Routes } = require('discord.js');
const express = require('express');
const fs = require('fs');
const config = require('./config');
const { commands, fullBadWords, shortExact } = require('./commands');

const app = express();
const PORT = process.env.PORT || 3000;
app.get('/', (req, res) => res.send('Zyre is online!'));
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
  if (!db[gid]) db[gid] = { badWords: [], logChannel: null, strikes: {} };
  return db[gid];
};

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  try {
    const rest = new REST({ version: '10' }).setToken(config.TOKEN);
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands.map((c) => c.toJSON()) });
    console.log('Zyre slash commands registered!');
  } catch (err) {
    console.error('Slash command registration failed:', err);
  }
});

client.on('messageCreate', async (message) => {
  if (!message.guild || message.author.bot) return;
  if (message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return;

  const db = loadDB();
  const cfg = getCfg(db, message.guild.id);
  const lower = message.content.toLowerCase();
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

  if (!hit) return;

  await message.delete().catch(() => {});
  cfg.strikes[message.author.id] = (cfg.strikes[message.author.id] || 0) + 1;
  const count = cfg.strikes[message.author.id];
  saveDB(db);

  message.author.send(`⚠️ Your message in **${message.guild.name}** was removed for **Bad Language** (**${hit}**).`).catch(() => {});

  let note = `⚠️ ${message.author}, watch your language! (Strike ${count}/3)`;
  if (count >= 3 && message.member?.moderatable) {
    await message.member.timeout(5 * 60 * 1000, 'Auto-Mod: 3 bad language strikes').catch(() => {});
    cfg.strikes[message.author.id] = 0;
    saveDB(db);
    note = `🔇 ${message.author} has been timed out for **5 minutes** for repeated bad language.`;
  }

  const warnMsg = await message.channel.send(note).catch(() => null);
  if (warnMsg) setTimeout(() => warnMsg.delete().catch(() => {}), 6000);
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

    if (cfg.logChannel) {
      guild.channels.cache.get(cfg.logChannel)?.send(`⚠️ **Warn** | ${target} warned by ${user} — *${reason}*`).catch(() => {});
    }

    return interaction.editReply(`⚠️ **${target.tag}** has been warned — *${reason}* ${dmSent ? '📩 *(DM sent)*' : '*(DMs closed)*'}`);
  }

  if (commandName === 'mute') {
    const target = interaction.options.getMember('user');
    const mins = interaction.options.getInteger('minutes');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    if (!target?.moderatable) return interaction.reply({ content: '❌ Cannot mute this user (check role hierarchy).', ephemeral: true });
    await target.timeout(mins * 60 * 1000, reason);
    return interaction.reply(`🔇 **${target.user.tag}** muted for **${mins}m** — *${reason}*`);
  }

  if (commandName === 'unmute') {
    const target = interaction.options.getMember('user');
    if (!target?.moderatable) return interaction.reply({ content: '❌ Cannot unmute this user.', ephemeral: true });
    await target.timeout(null);
    return interaction.reply(`🔊 **${target.user.tag}** has been unmuted.`);
  }

  if (commandName === 'kick') {
    const target = interaction.options.getMember('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    if (!target?.kickable) return interaction.reply({ content: '❌ Cannot kick this user (check role hierarchy).', ephemeral: true });
    await target.kick(reason);
    return interaction.reply(`👢 **${target.user.tag}** was kicked — *${reason}*`);
  }

  if (commandName === 'ban') {
    const target = interaction.options.getMember('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    if (!target?.bannable) return interaction.reply({ content: '❌ Cannot ban this user (check role hierarchy).', ephemeral: true });
    await target.ban({ reason });
    return interaction.reply(`🔨 **${target.user.tag}** was banned — *${reason}*`);
  }

  if (commandName === 'clear') {
    const amount = interaction.options.getInteger('amount');
    const deleted = await interaction.channel.bulkDelete(amount, true);
    return interaction.reply({ content: `🧹 Deleted **${deleted.size}** messages.`, ephemeral: true });
  }

  if (commandName === 'lock' || commandName === 'unlock') {
    const lock = commandName === 'lock';
    await interaction.channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: !lock });
    return interaction.reply(lock ? '🔒 Channel locked.' : '🔓 Channel unlocked.');
  }

  if (commandName === 'setmodlog') {
    const ch = interaction.options.getChannel('channel');
    cfg.logChannel = ch.id;
    saveDB(db);
    return interaction.reply({ content: `✅ Mod logs set to ${ch}.`, ephemeral: true });
  }

  if (commandName === 'badword') {
    const action = interaction.options.getString('action');
    const word = interaction.options.getString('word')?.toLowerCase().trim();
    if (action === 'list') {
      return interaction.reply({ content: `📝 Extra blocked words: ${cfg.badWords.length ? cfg.badWords.join(', ') : 'None (built-in filter active)'}`, ephemeral: true });
    }
    if (!word) return interaction.reply({ content: '❌ Provide a word to add or remove.', ephemeral: true });
    if (action === 'add') {
      if (!cfg.badWords.includes(word)) cfg.badWords.push(word);
      saveDB(db);
      return interaction.reply({ content: `✅ Added **${word}** to blocked words.`, ephemeral: true });
    }
    if (action === 'remove') {
      cfg.badWords = cfg.badWords.filter((w) => w !== word);
      saveDB(db);
      return interaction.reply({ content: `🗑️ Removed **${word}** from blocked words.`, ephemeral: true });
    }
  }
});

client.on('error', (err) => console.error('DISCORD CLIENT ERROR:', err));
client.login(config.TOKEN).catch((err) => console.error('DISCORD LOGIN FAILED:', err));
