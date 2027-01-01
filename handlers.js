const { PermissionFlagsBits, ChannelType } = require('discord.js');

async function handleInteraction(interaction, loadDB, saveDB, getCfg, snipes) {
  if (interaction.isButton() && interaction.customId.startsWith('mod_')) {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return interaction.reply({ content: '❌ Only Moderators can use these buttons.', ephemeral: true });
    }
    const parts = interaction.customId.split('_');
    const action = parts.at(1);

    if (action === 'del') {
      const ch = interaction.guild.channels.cache.get(parts.at(2));
      const msg = await ch?.messages.fetch(parts.at(3)).catch(() => null);
      if (!msg) return interaction.reply({ content: '⚠️ Message is already deleted.', ephemeral: true });
      await msg.delete().catch(() => {});
      return interaction.reply({ content: `🗑️ Message deleted by **${interaction.user.tag}**.` });
    }

    const member = await interaction.guild.members.fetch(parts.at(2)).catch(() => null);
    if (!member) return interaction.reply({ content: '❌ Member is no longer in the server.', ephemeral: true });

    if (action === 'to') {
      if (!member.moderatable) return interaction.reply({ content: '❌ Cannot timeout this user.', ephemeral: true });
      await member.timeout(10 * 60 * 1000, `Staff Flag button by ${interaction.user.tag}`);
      return interaction.reply({ content: `🔇 **${member.user.tag}** timed out for **10m** by **${interaction.user.tag}**.` });
    }
    if (action === 'kick') {
      if (!member.kickable) return interaction.reply({ content: '❌ Cannot kick this user.', ephemeral: true });
      await member.kick(`Staff Flag button by ${interaction.user.tag}`);
      return interaction.reply({ content: `👢 **${member.user.tag}** kicked by **${interaction.user.tag}**.` });
    }
    if (action === 'ban') {
      if (!member.bannable) return interaction.reply({ content: '❌ Cannot ban this user.', ephemeral: true });
      await member.ban({ reason: `Staff Flag button by ${interaction.user.tag}` });
      return interaction.reply({ content: `🔨 **${member.user.tag}** banned by **${interaction.user.tag}**.` });
    }
  }

  if (!interaction.isChatInputCommand() || !interaction.guild) return;
  const { commandName, guild, user } = interaction;
  const db = loadDB();
  const cfg = getCfg(db, guild.id);
  const log = (txt) => cfg.logChannel && guild.channels.cache.get(cfg.logChannel)?.send({ embeds: [{ description: txt, color: 0xE67E22, timestamp: new Date().toISOString() }] }).catch(() => {});

  if (commandName === 'warn') {
    await interaction.deferReply();
    const target = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason');
    if (!cfg.warnings[target.id]) cfg.warnings[target.id] = new Array();
    cfg.warnings[target.id].push({ reason, mod: user.tag, date: new Date().toLocaleDateString() });
    saveDB(db);
    const dmSent = await target.send({ embeds: [{ title: `⚠️ Warning from ${guild.name}`, description: 'You have received a warning from the moderation team.', fields: [{ name: 'Reason', value: reason }, { name: 'Moderator', value: user.tag, inline: true }], color: 0xE67E22 }] }).then(() => true).catch(() => false);
    log(`⚠️ **Warn** | ${target} warned by ${user} — *${reason}*`);
    return interaction.editReply(`⚠️ **${target.tag}** has been warned — *${reason}* ${dmSent ? '📩 *(DM sent)*' : '*(DMs closed)*'}`);
  }

  if (commandName === 'warnings') {
    const target = interaction.options.getUser('user');
    const list = cfg.warnings[target.id] || new Array();
    if (!list.length) return interaction.reply({ content: `✅ **${target.tag}** has no saved warnings.`, ephemeral: true });
    return interaction.reply({ embeds: [{ title: `📋 Warning History for ${target.tag}`, description: list.map((w, i) => `**${i + 1}.** *${w.reason}* — by **${w.mod}** (${w.date})`).join('\n').slice(0, 4000), color: 0xE67E22 }], ephemeral: true });
  }

  if (commandName === 'delwarn') {
    const target = interaction.options.getUser('user');
    const num = interaction.options.getInteger('number');
    const list = cfg.warnings[target.id] || new Array();
    if (!list.at(num - 1)) return interaction.reply({ content: `❌ Warning #${num} not found.`, ephemeral: true });
    const removed = list.splice(num - 1, 1).at(0);
    saveDB(db);
    log(`🗑️ **Delete Warn** | Removed #${num} (*${removed.reason}*) from ${target} by ${user}`);
    return interaction.reply({ content: `🗑️ Removed warning #${num} from **${target.tag}**.`, ephemeral: true });
  }

  if (commandName === 'clearwarns') {
    const target = interaction.options.getUser('user');
    delete cfg.warnings[target.id];
    saveDB(db);
    log(`🧹 **Clear Warns** | ${target} cleared by ${user}`);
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
    if (!target?.moderatable) return interaction.reply({ content: '❌ Cannot mute this user.', ephemeral: true });
    await target.timeout(mins * 60 * 1000, reason);
    log(`🔇 **Mute** | ${target} muted **${mins}m** by ${user} — *${reason}*`);
    return interaction.reply(`🔇 **${target.user.tag}** muted for **${mins}m** — *${reason}*`);
  }

  if (commandName === 'unmute') {
    const target = interaction.options.getMember('user');
    if (!target?.moderatable) return interaction.reply({ content: '❌ Cannot unmute this user.', ephemeral: true });
    await target.timeout(null);
    log(`🔊 **Unmute** | ${target} unmuted by ${user}`);
    return interaction.reply(`🔊 **${target.user.tag}** unmuted.`);
  }

  if (commandName === 'kick') {
    const target = interaction.options.getMember('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    if (!target?.kickable) return interaction.reply({ content: '❌ Cannot kick this user.', ephemeral: true });
    await target.kick(reason);
    log(`👢 **Kick** | **${target.user.tag}** kicked by ${user} — *${reason}*`);
    return interaction.reply(`👢 **${target.user.tag}** kicked — *${reason}*`);
  }

  if (commandName === 'ban') {
    const target = interaction.options.getMember('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    if (!target?.bannable) return interaction.reply({ content: '❌ Cannot ban this user.', ephemeral: true });
    await target.ban({ reason });
    log(`🔨 **Ban** | **${target.user.tag}** banned by ${user} — *${reason}*`);
    return interaction.reply(`🔨 **${target.user.tag}** banned — *${reason}*`);
  }

  if (commandName === 'softban') {
    const target = interaction.options.getMember('user');
    const reason = interaction.options.getString('reason') || 'Softban message purge';
    if (!target?.bannable) return interaction.reply({ content: '❌ Cannot softban this user.', ephemeral: true });
    await target.ban({ deleteMessageSeconds: 604800, reason });
    await guild.members.unban(target.id, 'Softban complete');
    log(`🧹 **Softban** | **${target.user.tag}** softbanned by ${user}`);
    return interaction.reply(`🧹 **${target.user.tag}** softbanned (7d messages purged).`);
  }

  if (commandName === 'unban') {
    const uid = interaction.options.getString('userid').trim();
    await guild.members.unban(uid).catch(() => null);
    log(`🔓 **Unban** | ID **${uid}** unbanned by ${user}`);
    return interaction.reply(`🔓 Unbanned user ID **${uid}**.`);
  }

  if (commandName === 'clear' || commandName === 'purge') {
    const amount = interaction.options.getInteger('amount');
    const filterUser = interaction.options.getUser('user');
    let deletedCount = 0;
    if (filterUser) {
      const fetched = await interaction.channel.messages.fetch({ limit: 100 });
      const deleted = await interaction.channel.bulkDelete(fetched.filter((m) => m.author.id === filterUser.id).first(amount), true);
      deletedCount = deleted.size;
    } else {
      const deleted = await interaction.channel.bulkDelete(amount, true);
      deletedCount = deleted.size;
    }
    log(`🧹 **Purge** | **${deletedCount}** messages deleted in ${interaction.channel} by ${user}`);
    return interaction.reply({ content: `🧹 Deleted **${deletedCount}** messages.`, ephemeral: true });
  }
  if (commandName === 'snipe') {
    const data = snipes.get(interaction.channel.id);
    if (!data) return interaction.reply({ content: '❌ Nothing to snipe here.', ephemeral: true });
    return interaction.reply({ embeds: [{ author: { name: data.author, icon_url: data.avatar }, description: data.content, footer: { text: 'Deleted message recovered' }, timestamp: new Date(data.time).toISOString(), color: 0x9B59B6 }] });
  }

  if (commandName === 'slowmode') {
    const secs = interaction.options.getInteger('seconds');
    await interaction.channel.setRateLimitPerUser(secs);
    return interaction.reply(secs === 0 ? '⚡ Slowmode disabled.' : `🐢 Slowmode set to **${secs}s**.`);
  }

  if (commandName === 'lock' || commandName === 'unlock') {
    const lock = commandName === 'lock';
    await interaction.channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: !lock });
    log(`${lock ? '🔒 **Channel Locked**' : '🔓 **Channel Unlocked**'} | ${interaction.channel} by ${user}`);
    return interaction.reply(lock ? '🔒 Channel locked.' : '🔓 Channel unlocked.');
  }

  if (commandName === 'lockdown') {
    await interaction.deferReply();
    const lock = interaction.options.getString('mode') === 'on';
    for (const [, ch] of guild.channels.cache.filter((c) => c.type === ChannelType.GuildText)) {
      await ch.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: !lock }).catch(() => {});
    }
    log(`${lock ? '🚨 **SERVER LOCKDOWN**' : '✅ **LOCKDOWN LIFTED**'} | By ${user}`);
    return interaction.editReply(lock ? '🚨 **Server Lockdown Activated!** All text channels locked.' : '✅ **Server Lockdown Lifted!**');
  }

  if (commandName === 'nick') {
    const target = interaction.options.getMember('user');
    const nickname = interaction.options.getString('nickname') || null;
    if (!target?.manageable) return interaction.reply({ content: '❌ Cannot edit nickname.', ephemeral: true });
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
    const ch = interaction.options.getChannel('channel') || interaction.channel;
    await ch.send({ embeds: [{ title: `📢 ${interaction.options.getString('title')}`, description: interaction.options.getString('message'), footer: { text: `Posted by ${user.tag}` }, color: 0x9B59B6, timestamp: new Date().toISOString() }] });
    return interaction.reply({ content: `✅ Announcement posted in ${ch}.`, ephemeral: true });
  }

  if (commandName === 'userinfo') {
    const target = interaction.options.getMember('user') || interaction.member;
    return interaction.reply({ embeds: [{ title: `👤 ${target.user.tag}`, thumbnail: { url: target.user.displayAvatarURL() }, fields: [{ name: 'User ID', value: target.id, inline: true }, { name: 'Joined', value: `<t:${Math.floor(target.joinedTimestamp / 1000)}:R>`, inline: true }, { name: 'Saved Warnings', value: `${(cfg.warnings[target.id] || new Array()).length}`, inline: true }], color: 0x9B59B6 }] });
  }

  if (commandName === 'serverinfo') {
    return interaction.reply({ embeds: [{ title: `🛡️ ${guild.name}`, thumbnail: { url: guild.iconURL() || '' }, fields: [{ name: 'Members', value: `${guild.memberCount}`, inline: true }, { name: 'Roles', value: `${guild.roles.cache.size}`, inline: true }, { name: 'Channels', value: `${guild.channels.cache.size}`, inline: true }, { name: 'Boosts', value: `Tier ${guild.premiumTier} (${guild.premiumSubscriptionCount || 0})`, inline: true }], color: 0x9B59B6 }] });
  }

  if (commandName === 'setmodlog') {
    cfg.logChannel = interaction.options.getChannel('channel').id;
    saveDB(db);
    return interaction.reply({ content: '✅ Moderation log channel set.', ephemeral: true });
  }

  if (commandName === 'setautomod') {
    cfg.automodChannel = interaction.options.getChannel('channel').id;
    saveDB(db);
    return interaction.reply({ content: '🚩 Staff Flag Auto-Mod channel set.', ephemeral: true });
  }

  if (commandName === 'autodelete') {
    const enabled = interaction.options.getBoolean('enabled');
    cfg.automod.autoDelete = enabled;
    saveDB(db);
    return interaction.reply({ content: enabled ? '🗑️ **Auto-Delete ON:** Flagged messages will be deleted immediately.' : '🚩 **Auto-Delete OFF:** Flagged messages stay in chat with Staff Flag buttons.', ephemeral: true });
  }

  if (commandName === 'automod') {
    const mod = interaction.options.getString('module');
    const enabled = interaction.options.getBoolean('enabled');
    if (mod === 'status' || enabled === null) {
      const a = cfg.automod;
      const bwOn = a.antiBadWords !== false;
      return interaction.reply({ embeds: [{ title: '🛡️ Zyre Auto-Mod Status', description: `• **Profanity Filter (Bad Words):** ${bwOn ? '✅ ON' : '❌ OFF'}\n• **Auto-Delete (/autodelete):** ${a.autoDelete ? '✅ ON' : '❌ OFF'}\n• **Anti-Spam:** ${a.antiSpam ? '✅ ON' : '❌ OFF'}\n• **Anti-Invite:** ${a.antiInvite ? '✅ ON' : '❌ OFF'}\n• **Anti-Links:** ${a.antiLinks ? '✅ ON' : '❌ OFF'}\n• **Anti-Caps:** ${a.antiCaps ? '✅ ON' : '❌ OFF'}`, color: 0x9B59B6 }], ephemeral: true });
    }
    cfg.automod[mod] = enabled;
    saveDB(db);
    return interaction.reply({ content: `🛡️ Updated **${mod}** to **${enabled ? 'ON' : 'OFF'}**.`, ephemeral: true });
  }

  if (commandName === 'badword') {
    const action = interaction.options.getString('action');
    const word = interaction.options.getString('word')?.toLowerCase().trim();
    if (action === 'list') return interaction.reply({ content: `📝 Extra blocked words: ${cfg.badWords.length ? cfg.badWords.join(', ') : 'None'}`, ephemeral: true });
    if (!word) return interaction.reply({ content: '❌ Provide a word.', ephemeral: true });
    if (action === 'add') {
      if (!cfg.badWords.includes(word)) cfg.badWords.push(word);
      saveDB(db);
      return interaction.reply({ content: `✅ Added **${word}**.`, ephemeral: true });
    }
    cfg.badWords = cfg.badWords.filter((w) => w !== word);
    saveDB(db);
    return interaction.reply({ content: `🗑️ Removed **${word}**.`, ephemeral: true });
  }

  if (commandName === 'whitelist') {
    const action = interaction.options.getString('action');
    const ch = interaction.options.getChannel('channel');
    if (!cfg.whitelistChannels) cfg.whitelistChannels = new Array();

    if (action === 'list') {
      const list = cfg.whitelistChannels.map((id) => `<#${id}>`).join(', ');
      return interaction.reply({ content: `✅ **Whitelisted Auto-Mod Channels:** ${list || 'None'}`, ephemeral: true });
    }
    if (!ch) return interaction.reply({ content: '❌ Select a channel to add or remove.', ephemeral: true });

    if (action === 'add') {
      if (!cfg.whitelistChannels.includes(ch.id)) cfg.whitelistChannels.push(ch.id);
      saveDB(db);
      return interaction.reply({ content: `✅ Added ${ch} to Auto-Mod whitelist (bad words, caps, spam & links ignored there).`, ephemeral: true });
    }
    cfg.whitelistChannels = cfg.whitelistChannels.filter((id) => id !== ch.id);
    saveDB(db);
    return interaction.reply({ content: `🗑️ Removed ${ch} from Auto-Mod whitelist.`, ephemeral: true });
  }
}

module.exports = { handleInteraction };
