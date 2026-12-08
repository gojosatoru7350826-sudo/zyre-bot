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
  if (hit) return triggerViolation(message, db, cfg, `Bad Language (${hit})`, hit);
