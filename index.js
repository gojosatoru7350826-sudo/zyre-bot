        const http = require('http');
const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('./config');

http.createServer((req, res) => { res.writeHead(200); res.end('TBZ | Zyre Online'); }).listen(process.env.PORT || 3000);

const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent]
});

const dbPath = path.join(__dirname, 'data.json');
const defaultBadWords = ['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'pussy', 'nigga', 'nigger', 'faggot', 'retard', 'kys', 'mc', 'bc', 'madarchod', 'bhenchod'];

function loadData() {
    try { return fs.existsSync(dbPath) ? JSON.parse(fs.readFileSync(dbPath, 'utf8')) : {}; } catch { return {}; }
}
function saveData(data) { fs.writeFileSync(dbPath, JSON.stringify(data, null, 2)); }
function getGuildConfig(guildId) {
    const data = loadData();
    if (!data[guildId]) {
        data[guildId] = { logChannel: null, antiInvite: true, antiLinks: true, antiScam: true, antiSpam: true, antiCaps: true, badWords: [...defaultBadWords], strikes: {}, warnings: {} };
        saveData(data);
    }
    return data[guildId];
}

async function flagToStaff(guild, message, rule, strike, recAction, color) {
    const cfg = getGuildConfig(guild.id);
    const logChannel = cfg.logChannel ? guild.channels.cache.get(cfg.logChannel) : null;
    if (!logChannel) return;

    const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle(`🚩 Flagged: ${rule} (Strike ${strike}/3)`)
        .setDescription(`**User:** ${message.author} (\`${message.author.tag}\`)\n**Channel:** ${message.channel}\n**Action:** ${recAction}\n**Message:**\n\`\`\`${(message.content || '[No text]').slice(0, 500)}\`\`\``)
        .setTimestamp()
        .setFooter({ text: 'TBZ | Zyre • Staff Flag System' });

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('↗️ Jump').setStyle(ButtonStyle.Link).setURL(message.url),
        new ButtonBuilder().setCustomId(`zyre_del_${message.channel.id}_${message.id}`).setLabel('🗑️ Delete').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`zyre_mute_${message.author.id}`).setLabel('🔇 Timeout 10m').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`zyre_ban_${message.author.id}`).setLabel('🔨 Ban').setStyle(ButtonStyle.Danger)
    );
    logChannel.send({ embeds: [embed], components: [row] }).catch(() => {});
}

async function processStrike(message, rule, recAction) {
    const { guild, author: user } = message;
    getGuildConfig(guild.id);
    const data = loadData();
    const cfg = data[guild.id];
    const strike = (cfg.strikes[user.id] || 0) + 1;

    if (strike === 1) {
        cfg.strikes[user.id] = 1;
        saveData(data);
        await message.reply(`⚠️ **Warning (1/3), ${user}!** Avoid **${rule}**. Flagged for staff review.`);
        await flagToStaff(guild, message, rule, 1, `Strike 1/3 — ${recAction}`, 0xf1c40f);
    } else if (strike === 2) {
        cfg.strikes[user.id] = 2;
        saveData(data);
        await message.reply(`🚨 **FINAL WARNING (2/3), ${user}!** Stop **${rule}** — **1 more strike = 5-minute timeout!**`);
        await flagToStaff(guild, message, rule, 2, `Strike 2/3 Final Warning — ${recAction}`, 0xe67e22);
    } else {
        cfg.strikes[user.id] = 0;
        saveData(data);
        const ok = await message.member.timeout(5 * 60 * 1000, `Zyre Auto-Mod: 3 Strikes (${rule})`).catch(() => null);
        await message.reply(ok ? `🔇 **${user} timed out for 5 minutes (Strike 3/3 — ${rule})!**` : `🚨 **${user} hit Strike 3/3 (${rule})!** (Drag Zyre role above members!)`);
        await flagToStaff(guild, message, rule, 3, `5m Timeout Applied (3/3) — ${recAction}`, 0xe74c3c);
    }
}

const spamMap = new Map();
const scamPatterns = [/robl[o0]x\.[a-z]{2,}/i, /r[o0]b[o0]x\./i, /roblox\.com\.[a-z]+/i, /free-?robux/i, /discord-?nitro/i, /dlscord\./i, /discorcl\./i, /grabify\.link/i, /iplogger\./i];
const inviteRegex = /(discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\/[a-zA-Z0-9-]+/i;
const urlRegex = /(https?:\/\/[^\s]+)/i;
const allowedDomains = ['roblox.com', 'youtube.com', 'youtu.be', 'tenor.com', 'giphy.com'];

const commands = [
    new SlashCommandBuilder().setName('modlog').setDescription('Set staff flag channel').setDefaultMemberPermissions(PermissionFlagsBits.Administrator).addChannelOption(o => o.setName('channel').setDescription('Log channel').setRequired(true)),
    new SlashCommandBuilder().setName('automod').setDescription('Toggle Auto-Mod filters').setDefaultMemberPermissions(PermissionFlagsBits.Administrator).addStringOption(o => o.setName('filter').setDescription('Filter').setRequired(true).addChoices({ name: 'Invites', value: 'antiInvite' }, { name: 'Links', value: 'antiLinks' }, { name: 'Scam', value: 'antiScam' }, { name: 'Spam', value: 'antiSpam' }, { name: 'Caps', value: 'antiCaps' })).addBooleanOption(o => o.setName('enabled').setDescription('ON/OFF').setRequired(true)),
    new SlashCommandBuilder().setName('badword').setDescription('Manage blocked words').setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages).addStringOption(o => o.setName('action').setDescription('Action').setRequired(true).addChoices({ name: 'Add', value: 'add' }, { name: 'Remove', value: 'remove' }, { name: 'List', value: 'list' })).addStringOption(o => o.setName('word').setDescription('Word')),
    new SlashCommandBuilder().setName('resetstrikes').setDescription('Reset user strikes').setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).addUserOption(o => o.setName('user').setDescription('User').setRequired(true)),
    new SlashCommandBuilder().setName('warn').setDescription('Warn a member').setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).addUserOption(o => o.setName('user').setDescription('User').setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(true)),
    new SlashCommandBuilder().setName('warnings').setDescription('Check user warnings & strikes').setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).addUserOption(o => o.setName('user').setDescription('User').setRequired(true)),
    new SlashCommandBuilder().setName('timeout').setDescription('Timeout a member').setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).addUserOption(o => o.setName('user').setDescription('User').setRequired(true)).addIntegerOption(o => o.setName('minutes').setDescription('Minutes').setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason')),
    new SlashCommandBuilder().setName('kick').setDescription('Kick a member').setDefaultMemberPermissions(PermissionFlagsBits.KickMembers).addUserOption(o => o.setName('user').setDescription('User').setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason')),
    new SlashCommandBuilder().setName('ban').setDescription('Ban a member').setDefaultMemberPermissions(PermissionFlagsBits.BanMembers).addUserOption(o => o.setName('user').setDescription('User').setRequired(true)).addStringOption(o => o.setName('reason').setDescription('Reason')),
    new SlashCommandBuilder().setName('clear').setDescription('Delete messages').setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages).addIntegerOption(o => o.setName('amount').setDescription('1-100').setRequired(true)),
    new SlashCommandBuilder().setName('lock').setDescription('Lock channel').setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
    new SlashCommandBuilder().setName('unlock').setDescription('Unlock channel').setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
].map(c => c.toJSON());

client.once('ready', async () => {
    console.log(`Logged in as ${client.user.tag}`);
    client.user.setActivity(`Watching ${client.guilds.cache.size} TBZ servers 🛡️`, { type: 3 });
    const rest = new REST({ version: '10' }).setToken(config.TOKEN);
    await rest.put(Routes.applicationCommands(config.CLIENT_ID), { body: commands });
    console.log('Zyre commands registered!');
});

client.on('messageCreate', async message => {
    if (!message.guild || message.author.bot || !message.member) return;
    if (message.member.permissions.has(PermissionFlagsBits.ManageMessages)) return;

    const cfg = getGuildConfig(message.guild.id);
    const content = message.content;

    if (cfg.antiScam && scamPatterns.some(rx => rx.test(content))) return processStrike(message, 'Suspected Scam Link', 'Delete & Ban if phishing');
    if (cfg.antiInvite && inviteRegex.test(content)) return processStrike(message, 'Unauthorized Discord Invite', 'Delete if unapproved promo');
    if (cfg.antiLinks && urlRegex.test(content) && !allowedDomains.some(d => content.toLowerCase().includes(d))) return processStrike(message, 'External Link', 'Check link safety');
    if (message.mentions.users.size >= 5 || message.mentions.everyone) return processStrike(message, 'Mass Mentioning', 'Timeout if ping spam');

      const lower = content.toLowerCase();
  const words = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const norm = lower
    .replace(/[@4]/g, 'a').replace(/[3]/g, 'e').replace(/[!1|]/g, 'i')
    .replace(/[0]/g, 'o').replace(/[$5]/g, 's').replace(/[7+]/g, 't')
    .replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');

  const fullBadWords = [
    // English base & phonetic/alternative bypasses
    'fuck', 'fuhk', 'fuk', 'fck', 'fvck', 'phuck', 'fuq', 'fuxk', 'fawk', 'fcku', 'fucker', 'fucking', 'motherfucker', 'mf', 'mfer',
    'shit', 'shyt', 'shiit', 'sht', 'bullshit',
    'bitch', 'biatch', 'bich', 'btch', 'bytch',
    'asshole', 'ashole', 'ahole', 'azz', 'dumbass', 'jackass',
    'dick', 'dik', 'dck', 'dickhead', 'dikhead', 'cock', 'cok', 'pussy', 'puss', 'pusy',
    'cunt', 'kunt', 'slut', 'whore', 'hore', 'bastard', 'retard', 'retarded',
    'nigga', 'niga', 'niqqa', 'nigger', 'niger', 'faggot', 'fag',
    'stfu', 'sybau', 'kys',
    // Hinglish base & alternative bypasses
    'bhenchod', 'bhosdike', 'bsdk', 'madarchod', 'chutiya', 'chut', 'gandu', 'gaandu', 'lawde', 'laude', 'loda', 'randi', 'harami', 'kamina', 'kameena'
  ];

  const shortExact = ['mf', 'bc', 'mc', 'fag', 'ass', 'dik', 'dck', 'fuk', 'fck', 'fuq', 'sht', 'azz', 'kys'];

  const hit = [...cfg.badWords, ...fullBadWords].find(w => {
    const wl = w.toLowerCase();
    const cleanW = wl.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
    if (shortExact.includes(wl)) return words.includes(wl);
    return lower.includes(wl) || (cleanW.length >= 4 && norm.includes(cleanW));
  });
  if (hit) return processStrike(message, `Bad Language (\`${hit}\`)`, 'Delete if severe toxicity');


    if (cfg.antiCaps && content.length >= 15) {
        const letters = content.replace(/[^a-zA-Z]/g, '');
        if (letters.length >= 12 && letters.replace(/[^A-Z]/g, '').length / letters.length >= 0.75) return processStrike(message, 'Excessive CAPS', 'Monitor chat');
    }

    if (cfg.antiSpam) {
        const key = `${message.guild.id}-${message.author.id}`;
        const now = Date.now();
        const times = (spamMap.get(key) || []).filter(t => now - t < 4000);
        times.push(now);
        spamMap.set(key, times);
        if (times.length >= 5) { spamMap.delete(key); return processStrike(message, 'Chat Spamming', 'Use /clear if needed'); }
    }
});

client.on('interactionCreate', async interaction => {
    if (interaction.isButton()) {
        if (!interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)) return interaction.reply({ content: '❌ Staff only.', ephemeral: true });
        const [, action, a, b] = interaction.customId.split('_');
        if (action === 'del') {
            const msg = await interaction.guild.channels.cache.get(a)?.messages.fetch(b).catch(() => null);
            if (!msg) return interaction.reply({ content: '⚠️ Already deleted.', ephemeral: true });
            await msg.delete().catch(() => {});
            return interaction.reply(`🗑️ Deleted by ${interaction.user}.`);
        }
        if (action === 'mute') {
            const m = await interaction.guild.members.fetch(a).catch(() => null);
            if (!m || !m.moderatable) return interaction.reply({ content: '❌ Cannot timeout.', ephemeral: true });
            await m.timeout(10 * 60 * 1000, `Flag action by ${interaction.user.tag}`);
            return interaction.reply(`🔇 **${m.user.tag}** timed out 10m by ${interaction.user}.`);
        }
        if (action === 'ban') {
            await interaction.guild.members.ban(a, { reason: `Flag ban by ${interaction.user.tag}` }).catch(() => null);
            return interaction.reply(`🔨 User \`${a}\` banned by ${interaction.user}.`);
        }
    }

    if (!interaction.isChatInputCommand()) return;
    const { commandName, guild, channel, user } = interaction;
    getGuildConfig(guild.id);
    const data = loadData();
    const cfg = data[guild.id];

    if (commandName === 'modlog') { cfg.logChannel = interaction.options.getChannel('channel').id; saveData(data); return interaction.reply({ content: `✅ Flag channel set to <#${cfg.logChannel}>.`, ephemeral: true }); }
    if (commandName === 'automod') { const f = interaction.options.getString('filter'); const e = interaction.options.getBoolean('enabled'); cfg[f] = e; saveData(data); return interaction.reply({ content: `✅ **${f}** is now **${e ? 'ON' : 'OFF'}**.`, ephemeral: true }); }
    if (commandName === 'badword') {
        const act = interaction.options.getString('action');
        const w = interaction.options.getString('word')?.toLowerCase().trim();
        if (act === 'list') return interaction.reply({ content: cfg.badWords.map(x => `\`${x}\``).join(', ') || 'None', ephemeral: true });
        if (!w) return interaction.reply({ content: '❌ Enter a word.', ephemeral: true });
        if (act === 'add' && !cfg.badWords.includes(w)) cfg.badWords.push(w);
        if (act === 'remove') cfg.badWords = cfg.badWords.filter(x => x !== w);
        saveData(data);
        return interaction.reply({ content: `✅ Updated blocked words (\`${w}\`).`, ephemeral: true });
    }
    if (commandName === 'resetstrikes') { const t = interaction.options.getUser('user'); cfg.strikes[t.id] = 0; saveData(data); return interaction.reply({ content: `✅ Reset **${t.tag}** to 0/3 strikes.`, ephemeral: true }); }

          if (commandName === 'warn') {
    await interaction.deferReply();
    const t = interaction.options.getUser('user');
    const r = interaction.options.getString('reason');
    if (!cfg.warnings[t.id]) cfg.warnings[t.id] = [];
    cfg.warnings[t.id].push({ reason: r, mod: user.tag, date: new Date().toLocaleDateString() });
    saveData(data);

    const dmSent = await t.send({
      embeds: [{
        title: `⚠️ Warning from ${guild.name}`,
        description: `You have received a warning from the moderation team.`,
        fields: [
          { name: 'Reason', value: r },
          { name: 'Moderator', value: user.tag, inline: true },
        ],
        color: 0xE67E22,
      }],
    }).then(() => true).catch(() => false);

    return interaction.editReply(
      `⚠️ **${t.tag}** has been warned — *${r}* ${dmSent ? '📩 *(DM sent)*' : '*(DMs closed)*'}`
    );
  }

    if (commandName === 'warnings') {
        const t = interaction.options.getUser('user'); const list = cfg.warnings[t.id] || [];
        return interaction.reply({ content: `🛡️ **${t.tag}** — Strikes: **${cfg.strikes[t.id] || 0}/3** | Warnings: **${list.length}**\n${list.map((w, i) => `${i + 1}. ${w.reason}`).join('\n')}`, ephemeral: true });
    }
    if (commandName === 'timeout') {
        const m = interaction.options.getMember('user'); const mins = interaction.options.getInteger('minutes'); const r = interaction.options.getString('reason') || 'No reason';
        if (!m || !m.moderatable) return interaction.reply({ content: '❌ Cannot timeout.', ephemeral: true });
        await m.timeout(mins * 60 * 1000, r);
        return interaction.reply(`🔇 Timed out **${m.user.tag}** for **${mins}m** — *${r}*`);
    }
    if (commandName === 'kick') {
        const m = interaction.options.getMember('user'); const r = interaction.options.getString('reason') || 'No reason';
        if (!m || !m.kickable) return interaction.reply({ content: '❌ Cannot kick.', ephemeral: true });
        await m.kick(r);
        return interaction.reply(`👢 Kicked **${m.user.tag}** — *${r}*`);
    }
    if (commandName === 'ban') {
        const t = interaction.options.getUser('user'); const r = interaction.options.getString('reason') || 'No reason';
        await guild.members.ban(t.id, { reason: r }).catch(() => null);
        return interaction.reply(`🔨 Banned **${t.tag}** — *${r}*`);
    }
    if (commandName === 'clear') { const d = await channel.bulkDelete(Math.min(Math.max(interaction.options.getInteger('amount'), 1), 100), true); return interaction.reply({ content: `🧹 Deleted **${d.size}** messages.`, ephemeral: true }); }
    if (commandName === 'lock') { await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: false }); return interaction.reply('🔒 Channel locked.'); }
    if (commandName === 'unlock') { await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: null }); return interaction.reply('🔓 Channel unlocked.'); }
});

client.login(config.TOKEN);
