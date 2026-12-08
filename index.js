async function triggerViolation(message, db, cfg, label, badWordHit = null) {
  const autoDelete = Boolean(cfg.automod.autoDelete);

  cfg.strikes[message.author.id] = (cfg.strikes[message.author.id] || 0) + 1;
  const count = cfg.strikes[message.author.id];
  if (!cfg.warnings[message.author.id]) cfg.warnings[message.author.id] = new Array();
  cfg.warnings[message.author.id].push({
    reason: `Auto-Mod: ${label}`,
    mod: 'Zyre Auto-Mod',
    date: new Date().toLocaleDateString(),
  });
  saveDB(db);

  // Format label with ||spoiler|| around the bad word for chat reply
  const chatLabel = badWordHit
    ? `Bad Language (||\`${badWordHit}\`||)`
    : label;

  if (autoDelete) {
    await message.delete().catch(() => {});
    const notice = await message.channel.send(
      `⚠️ **Warning (${count}/3), ${message.author}!**\nAvoid **${chatLabel}**. Message auto-deleted.`
    ).catch(() => null);
    if (notice) setTimeout(() => notice.delete().catch(() => {}), 8000);
  } else {
    await message.reply(
      `⚠️ **Warning (${count}/3), ${message.author}!**\nAvoid **${chatLabel}**. Flagged for staff review.`
    ).catch(() => {});
  }

  const flagChId = cfg.automodChannel || cfg.logChannel;
  if (flagChId) {
    const flagCh = message.guild.channels.cache.get(flagChId);
    if (flagCh) {
      const uid = message.author.id;
      const cid = message.channel.id;
      const mid = message.id;
      const actionHint = autoDelete
        ? `Strike ${count}/3 — Message auto-deleted`
        : count === 1
          ? 'Strike 1/3 — Delete if severe toxicity'
          : count === 2
            ? 'Strike 2/3 — Monitor or Timeout 10m'
            : 'Strike 3/3 — Timeout / Kick recommended';

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setEmoji('↗️').setLabel('Jump').setStyle(ButtonStyle.Link).setURL(message.url),
        new ButtonBuilder().setCustomId(`mod_del_${cid}_${mid}`).setEmoji('🗑️').setLabel('Delete').setStyle(ButtonStyle.Secondary).setDisabled(autoDelete),
        new ButtonBuilder().setCustomId(`mod_to_${uid}`).setEmoji('🔇').setLabel('Timeout 10m').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`mod_kick_${uid}`).setEmoji('👢').setLabel('Kick').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(`mod_ban_${uid}`).setEmoji('🔨').setLabel('Ban').setStyle(ButtonStyle.Danger)
      );

      const codeFence = '\x60\x60\x60';
      flagCh.send({
        embeds: [{
          title: `🚩 Flagged: ${label} (Strike ${count}/3)`,
          description: [
            `**User:** ${message.author} (${message.author.username})`,
            `**Channel:** ${message.channel}`,
            `**Action:** ${actionHint}`,
            `**Message:**`,
            `${codeFence}\n${message.content.slice(0, 900)}\n${codeFence}`,
          ].join('\n'),
          footer: { text: 'TBZ | Zyre • Staff Flag System' },
          color: count >= 3 ? 0xE74C3C : 0xF1C40F,
          timestamp: new Date().toISOString(),
        }],
        components: [row],
      }).catch(() => {});
    }
  }
}
client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  try {
    const rest = new REST({ version: '10' }).setToken(config.TOKEN);
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands.map((c) => c.toJSON()) });
    console.log('Zyre 27 slash commands registered!');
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

  const words = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const norm = lower
    .replace(/[@4]/g, 'a').replace(/3/g, 'e').replace(/[!1|]/g, 'i')
    .replace(/0/g, 'o').replace(/[$5]/g, 's').replace(/[7+]/g, 't')
    .replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');

  const hit = [...cfg.badWords, ...fullBadWords].find((w) => {
    const wl = w.toLowerCase();
    const cleanW = wl.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
    if (shortExact.includes(wl)) return words.includes(wl);
    return lower.includes(wl) || (cleanW.length >= 4 && norm.includes(cleanW));
  });
  if (hit) return triggerViolation(message, db, cfg, `Bad Language (${hit})`, hit);

  if (cfg.automod.antiInvite && /(discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\/[a-z0-9-]+/i.test(message.content)) {
    return triggerViolation(message, db, cfg, 'Discord Server Invite');
  }

  if (cfg.automod.antiLinks && /https?:\/\/[^\s]+/i.test(message.content)) {
    return triggerViolation(message, db, cfg, 'External Link');
  }

  const letters = message.content.replace(/[^a-zA-Z]/g, '');
  if (cfg.automod.antiCaps && letters.length >= 10) {
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length >= 0.75) return triggerViolation(message, db, cfg, 'Excessive Caps');
  }

  if (cfg.automod.antiSpam) {
    const now = Date.now();
    const key = `${message.guild.id}-${message.author.id}`;
    const recent = (spamMap.get(key) || new Array()).filter((t) => now - t < 5000);
    recent.push(now);
    spamMap.set(key, recent);
    if (recent.length >= 5) {
      spamMap.delete(key);
      return triggerViolation(message, db, cfg, 'Message Spamming');
    }
  }
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isButton() && interaction.customId.startsWith('mod_')) {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return interaction.reply({ content: '❌ Only Moderators can use these buttons.', ephemeral: true });
    }
    const parts = interaction.customId.split('_');
    const action = parts.at(1);

    if (action === 'del') {
      const cid = parts.at(2);
      const mid = parts.at(3);
      const ch = interaction.guild.channels.cache.get(cid);
      const msg = await ch?.messages.fetch(mid).catch(() => null);
      if (!msg) return interaction.reply({ content: '⚠️ Message is already deleted.', ephemeral: true });
      await msg.delete().catch(() => {});
      return interaction.reply({ content: `🗑️ Message deleted by **${interaction.user.tag}**.` });
    }

    const targetId = parts.at(2);
    const member = await interaction.guild.members.fetch(targetId).catch(() => null);
    if (!member) return interaction.reply({ content: '❌ Member is no longer in the server.', ephemeral: true });

    if (action === 'to') {
      if (!member.moderatable) return interaction.reply({ content: '❌ Cannot timeout this user (check role hierarchy).', ephemeral: true });
      await member.timeout(10 * 60 * 1000, `Staff Flag button by ${interaction.user.tag}`);
      return interaction.reply({ content: `🔇 **${member.user.tag}** timed out for **10 minutes** by **${interaction.user.tag}**.` });
    }
    if (action === 'kick') {
      if (!member.kickable) return interaction.reply({ content: '❌ Cannot kick this user (check role hierarchy).', ephemeral: true });
      await member.kick(`Staff Flag button by ${interaction.user.tag}`);
      return interaction.reply({ content: `👢 **${member.user.tag}** kicked by **${interaction.user.tag}**.` });
    }
    if (action === 'ban') {
      if (!member.bannable) return interaction.reply({ content: '❌ Cannot ban this user (check role hierarchy).', ephemeral: true });
      await member.ban({ reason: `Staff Flag button by ${interaction.user.tag}` });
      return interaction.reply({ content: `🔨 **${member.user.tag}** banned by **${interaction.user.tag}**.` });
    }
  }

  if (!interaction.isChatInputCommand() || !interaction.guild) return;
  const { commandName, guild, user } = interaction;
  const db = loadDB();
  const cfg = getCfg(db, guild.id);

  if (commandName === 'warn') {
    await interaction.deferReply();
    const target = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason');

    if (!cfg.warnings[target.id]) cfg.warnings[target.id] = new Array();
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
    const list = cfg.warnings[target.id] || new Array();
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
    const list = cfg.warnings[target.id] || new Array();
    if (!list.at(num - 1)) return interaction.reply({ content: `❌ Warning #${num} not found for **${target.tag}**.`, ephemeral: true });
    const removed = list.splice(num - 1, 1).at(0);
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

  if (commandName === 'kick') {
    const target = interaction.options.getMember('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    if (!target?.kickable) return interaction.reply({ content: '❌ Cannot kick this user (check role hierarchy).', ephemeral: true });
    await target.kick(reason);
    sendLog(guild, cfg, `👢 **Kick** | **${target.user.tag}** kicked by ${user} — *${reason}*`);
    return interaction.reply(`👢 **${target.user.tag}** was kicked — *${reason}*`);
  }

  if (commandName === 'ban') {
    const target = interaction.options.getMember('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    if (!target?.bannable) return interaction.reply({ content: '❌ Cannot ban this user (check role hierarchy).', ephemeral: true });
    await target.ban({ reason });
    sendLog(guild, cfg, `🔨 **Ban** | **${target.user.tag}** banned by ${user} — *${reason}*`);
    return interaction.reply(`🔨 **${target.user.tag}** was banned — *${reason}*`);
  }

  if (commandName === 'softban') {
    const target = interaction.options.getMember('user');
    const reason = interaction.options.getString('reason') || 'Softban message purge';
    if (!target?.bannable) return interaction.reply({ content: '❌ Cannot softban this user (check role hierarchy).', ephemeral: true });
    await target.ban({ deleteMessageSeconds: 604800, reason });
    await guild.members.unban(target.id, 'Softban complete');
    sendLog(guild, cfg, `🧹 **Softban** | **${target.user.tag}** softbanned (7d messages purged) by ${user} — *${reason}*`);
    return interaction.reply(`🧹 **${target.user.tag}** was softbanned (recent messages purged) — *${reason}*`);
  }

  if (commandName === 'unban') {
    const uid = interaction.options.getString('userid').trim();
    await guild.members.unban(uid).catch(() => null);
    sendLog(guild, cfg, `🔓 **Unban** | User ID **${uid}** unbanned by ${user}`);
    return interaction.reply(`🔓 Unbanned user ID **${uid}**.`);
  }

  if (commandName === 'clear') {
    const amount = interaction.options.getInteger('amount');
    const filterUser = interaction.options.getUser('user');
    let deletedCount = 0;
    if (filterUser) {
      const fetched = await interaction.channel.messages.fetch({ limit: 100 });
      const toDelete = fetched.filter((m) => m.author.id === filterUser.id).first(amount);
      const deleted = await interaction.channel.bulkDelete(toDelete, true);
      deletedCount = deleted.size;
    } else {
      const deleted = await interaction.channel.bulkDelete(amount, true);
      deletedCount = deleted.size;
    }
    sendLog(guild, cfg, `🧹 **Clear** | **${deletedCount}** messages deleted in ${interaction.channel} by ${user}`);
    return interaction.reply({ content: `🧹 Deleted **${deletedCount}** messages.`, ephemeral: true });
  }

  if (commandName === 'snipe') {
    const data = snipes.get(interaction.channel.id);
    if (!data) return interaction.reply({ content: '❌ Nothing to snipe in this channel.', ephemeral: true });
    return interaction.reply({
      embeds: [{
        author: { name: data.author, icon_url: data.avatar },
        description: data.content,
        footer: { text: 'Deleted message recovered' },
        timestamp: new Date(data.time).toISOString(),
        color: 0x9B59B6,
      }],
    });
  }

  if (commandName === 'slowmode') {
    const secs = interaction.options.getInteger('seconds');
    await interaction.channel.setRateLimitPerUser(secs);
    return interaction.reply(secs === 0 ? '⚡ Slowmode disabled.' : `🐢 Slowmode set to **${secs}s**.`);
  }

  if (commandName === 'lock' || commandName === 'unlock') {
    const lock = commandName === 'lock';
    await interaction.channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: !lock });
    sendLog(guild, cfg, `${lock ? '🔒 **Channel Locked**' : '🔓 **Channel Unlocked**'} | ${interaction.channel} by ${user}`);
    return interaction.reply(lock ? '🔒 Channel locked.' : '🔓 Channel unlocked.');
  }

  if (commandName === 'lockdown') {
    await interaction.deferReply();
    const lock = interaction.options.getString('mode') === 'on';
    const textChannels = guild.channels.cache.filter((c) => c.type === ChannelType.GuildText);
    for (const [, ch] of textChannels) {
      await ch.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: !lock }).catch(() => {});
    }
    sendLog(guild, cfg, `${lock ? '🚨 **SERVER LOCKDOWN STARTED**' : '✅ **SERVER LOCKDOWN LIFTED**'} | Triggered by ${user}`);
    return interaction.editReply(lock ? '🚨 **Emergency Server Lockdown Activated!** All text channels locked.' : '✅ **Server Lockdown Lifted!** Text channels unlocked.');
  }

  if (commandName === 'nick') {
    const target = interaction.options.getMember('user');
    const nickname = interaction.options.getString('nickname') || null;
    if (!target?.manageable) return interaction.reply({ content: '❌ Cannot edit nickname (check role hierarchy).', ephemeral: true });
    await target.setNickname(nickname);
    return interaction.reply(`✏️ Updated nickname for **${target.user.tag}** to **${nickname || 'Default'}**.`);
  }

  if (commandName === 'role') {
    const action = interaction.options.getString('action');
    const target = interaction.options.getMember('user');
    const role = interaction.options.getRole('role');
    if (action === 'add') {
      await target.roles.add(role);
      return interaction.reply(`✅ Added **${role.name}** to **${target.user.tag}**.`);
    }
    await target.roles.remove(role);
    return interaction.reply(`🗑️ Removed **${role.name}** from **${target.user.tag}**.`);
  }

  if (commandName === 'announce') {
    const title = interaction.options.getString('title');
    const msg = interaction.options.getString('message');
    const ch = interaction.options.getChannel('channel') || interaction.channel;
    await ch.send({
      embeds: [{
        title: `📢 ${title}`,
        description: msg,
        footer: { text: `Posted by ${user.tag}` },
        color: 0x9B59B6,
        timestamp: new Date().toISOString(),
      }],
    });
    return interaction.reply({ content: `✅ Announcement posted in ${ch}.`, ephemeral: true });
  }

  if (commandName === 'userinfo') {
    const target = interaction.options.getMember('user') || interaction.member;
    const warnCount = (cfg.warnings[target.id] || new Array()).length;
    return interaction.reply({
      embeds: [{
        title: `👤 ${target.user.tag}`,
        thumbnail: { url: target.user.displayAvatarURL() },
        fields: [
          { name: 'User ID', value: target.id, inline: true },
          { name: 'Joined Server', value: `<t:${Math.floor(target.joinedTimestamp / 1000)}:R>`, inline: true },
          { name: 'Account Created', value: `<t:${Math.floor(target.user.createdTimestamp / 1000)}:R>`, inline: true },
          { name: 'Saved Warnings', value: `${warnCount}`, inline: true },
        ],
        color: 0x9B59B6,
      }],
    });
  }

  if (commandName === 'serverinfo') {
    return interaction.reply({
      embeds: [{
        title: `🛡️ ${guild.name}`,
        thumbnail: { url: guild.iconURL() || '' },
        fields: [
          { name: 'Members', value: `${guild.memberCount}`, inline: true },
          { name: 'Roles', value: `${guild.roles.cache.size}`, inline: true },
          { name: 'Channels', value: `${guild.channels.cache.size}`, inline: true },
          { name: 'Boost Level', value: `Tier ${guild.premiumTier} (${guild.premiumSubscriptionCount || 0} boosts)`, inline: true },
        ],
        color: 0x9B59B6,
      }],
    });
  }

  if (commandName === 'setmodlog') {
    const ch = interaction.options.getChannel('channel');
    cfg.logChannel = ch.id;
    saveDB(db);
    return interaction.reply({ content: `✅ Moderation log channel set to ${ch}.`, ephemeral: true });
  }

  if (commandName === 'setautomod') {
    const ch = interaction.options.getChannel('channel');
    cfg.automodChannel = ch.id;
    saveDB(db);
    return interaction.reply({ content: `🚩 Staff Flag Auto-Mod channel set to ${ch}.`, ephemeral: true });
  }

  if (commandName === 'autodelete') {
    const enabled = interaction.options.getBoolean('enabled');
    cfg.automod.autoDelete = enabled;
    saveDB(db);
    return interaction.reply({
      content: enabled
        ? '🗑️ **Auto-Delete ON:** Flagged messages will be deleted immediately.'
        : '🚩 **Auto-Delete OFF:** Flagged messages will stay in chat and send a Staff Flag card with **Jump / Delete / Timeout 10m / Kick / Ban** buttons.',
      ephemeral: true,
    });
  }

  if (commandName === 'automod') {
    const mod = interaction.options.getString('module');
    const enabled = interaction.options.getBoolean('enabled');
    if (mod === 'status' || enabled === null) {
      const a = cfg.automod;
      return interaction.reply({
        embeds: [{
          title: '🛡️ Zyre Auto-Mod Status',
          description: [
            `• **Profanity & Bypass Filter (60+ words):** ✅ Active`,
            `• **Instant Auto-Delete (/autodelete):** ${a.autoDelete ? '✅ ON' : '❌ OFF (Staff Flag Only)'}`,
            `• **Anti-Spam:** ${a.antiSpam ? '✅ ON' : '❌ OFF'}`,
            `• **Anti-Invite (discord.gg):** ${a.antiInvite ? '✅ ON' : '❌ OFF'}`,
            `• **Anti-Links (URLs):** ${a.antiLinks ? '✅ ON' : '❌ OFF'}`,
            `• **Anti-Caps (Shouting):** ${a.antiCaps ? '✅ ON' : '❌ OFF'}`,
          ].join('\n'),
          color: 0x9B59B6,
        }],
        ephemeral: true,
      });
    }
    cfg.automod[mod] = enabled;
    saveDB(db);
    return interaction.reply({ content: `🛡️ Updated **${mod}** to **${enabled ? 'ON' : 'OFF'}**.`, ephemeral: true });
  }

  if (commandName === 'badword') {
    const action = interaction.options.getString('action');
    const word = interaction.options.getString('word')?.toLowerCase().trim();
    if (action === 'list') {
      return interaction.reply({ content: `📝 Extra blocked words: ${cfg.badWords.length ? cfg.badWords.join(', ') : 'None (built-in 60+ word filter active)'}`, ephemeral: true });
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

