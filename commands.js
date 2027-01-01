const { PermissionFlagsBits, SlashCommandBuilder } = require('discord.js');

const commands = [
  new SlashCommandBuilder()
    .setName('warn')
    .setDescription('Warn a member, save to history, and DM their profile')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member to warn').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for warning').setRequired(true)),

  new SlashCommandBuilder()
    .setName('warnings')
    .setDescription('View saved warning history for a member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member to check').setRequired(true)),

  new SlashCommandBuilder()
    .setName('delwarn')
    .setDescription('Delete a specific warning by its number')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
    .addIntegerOption((o) => o.setName('number').setDescription('Warning number from /warnings').setMinValue(1).setRequired(true)),

  new SlashCommandBuilder()
    .setName('clearwarns')
    .setDescription('Clear all saved warnings for a member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member to clear').setRequired(true)),

  new SlashCommandBuilder()
    .setName('resetstrikes')
    .setDescription('Reset Auto-Mod strikes for a member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member to reset').setRequired(true)),

  new SlashCommandBuilder()
    .setName('mute')
    .setDescription('Timeout a member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member to mute').setRequired(true))
    .addIntegerOption((o) => o.setName('minutes').setDescription('Duration in minutes').setMinValue(1).setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(false)),

  new SlashCommandBuilder()
    .setName('unmute')
    .setDescription('Remove timeout from a member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member to unmute').setRequired(true)),

  new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Kick a member from the server')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member to kick').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(false)),

  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Ban a member from the server')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member to ban').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(false)),

  new SlashCommandBuilder()
    .setName('softban')
    .setDescription('Ban and immediately unban a user to purge their recent messages')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member to softban').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(false)),

  new SlashCommandBuilder()
    .setName('unban')
    .setDescription('Unban a user by User ID')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addStringOption((o) => o.setName('userid').setDescription('User ID to unban').setRequired(true)),

  new SlashCommandBuilder()
    .setName('clear')
    .setDescription('Bulk delete messages (1-100), optionally from one user')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((o) => o.setName('amount').setDescription('Number of messages (1-100)').setMinValue(1).setMaxValue(100).setRequired(true))
    .addUserOption((o) => o.setName('user').setDescription('Only delete messages from this user').setRequired(false)),

  new SlashCommandBuilder()
    .setName('purge')
    .setDescription('Bulk delete messages (1-100), optionally from one user')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((o) => o.setName('amount').setDescription('Number of messages (1-100)').setMinValue(1).setMaxValue(100).setRequired(true))
    .addUserOption((o) => o.setName('user').setDescription('Only delete messages from this user').setRequired(false)),

  new SlashCommandBuilder()
    .setName('snipe')
    .setDescription('Recover the last deleted message in this channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName('slowmode')
    .setDescription('Set channel slowmode in seconds (0 to disable)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addIntegerOption((o) => o.setName('seconds').setDescription('Seconds (0-21600)').setMinValue(0).setMaxValue(21600).setRequired(true)),
  new SlashCommandBuilder()
    .setName('lock')
    .setDescription('Lock the current channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('Unlock the current channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  new SlashCommandBuilder()
    .setName('lockdown')
    .setDescription('Emergency server-wide lockdown (locks or unlocks all text channels)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((o) =>
      o.setName('mode').setDescription('Start or End lockdown').setRequired(true)
        .addChoices({ name: 'Start Lockdown', value: 'on' }, { name: 'End Lockdown', value: 'off' })
    ),

  new SlashCommandBuilder()
    .setName('nick')
    .setDescription('Change a member nickname')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames)
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
    .addStringOption((o) => o.setName('nickname').setDescription('New nickname (leave blank to reset)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('role')
    .setDescription('Add or remove a role from a member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addStringOption((o) =>
      o.setName('action').setDescription('Add or Remove').setRequired(true)
        .addChoices({ name: 'Add', value: 'add' }, { name: 'Remove', value: 'remove' })
    )
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
    .addRoleOption((o) => o.setName('role').setDescription('Role').setRequired(true)),

  new SlashCommandBuilder()
    .setName('announce')
    .setDescription('Post a professional staff announcement embed')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName('title').setDescription('Announcement title').setRequired(true))
    .addStringOption((o) => o.setName('message').setDescription('Announcement message').setRequired(true))
    .addChannelOption((o) => o.setName('channel').setDescription('Target channel (defaults to current)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('userinfo')
    .setDescription('View details and warning count for a member')
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(false)),

  new SlashCommandBuilder()
    .setName('serverinfo')
    .setDescription('View server stats, boosts, and security status'),

  new SlashCommandBuilder()
    .setName('setmodlog')
    .setDescription('Set the Moderation log channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption((o) => o.setName('channel').setDescription('Moderation log channel').setRequired(true)),

  new SlashCommandBuilder()
    .setName('setautomod')
    .setDescription('Set the #auto-mod Staff Flag alert channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption((o) => o.setName('channel').setDescription('Auto-Mod alert channel').setRequired(true)),

  new SlashCommandBuilder()
    .setName('autodelete')
    .setDescription('Toggle instant auto-delete of flagged messages (ON = Delete, OFF = Flag only)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addBooleanOption((o) => o.setName('enabled').setDescription('True = Auto-Delete immediately, False = Flag only').setRequired(true)),

  new SlashCommandBuilder()
    .setName('automod')
    .setDescription('Configure Auto-Mod protections (bad words, anti-spam, anti-invite, anti-links, anti-caps)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((o) =>
      o.setName('module').setDescription('Auto-Mod rule').setRequired(true)
        .addChoices(
          { name: 'Profanity Filter (Bad Words)', value: 'antiBadWords' },
          { name: 'Anti-Spam', value: 'antiSpam' },
          { name: 'Anti-Invite (discord.gg)', value: 'antiInvite' },
          { name: 'Anti-Links (URLs)', value: 'antiLinks' },
          { name: 'Anti-Caps (Shouting)', value: 'antiCaps' },
          { name: 'View Status', value: 'status' }
        )
    )
    .addBooleanOption((o) => o.setName('enabled').setDescription('Turn ON or OFF').setRequired(false)),

  new SlashCommandBuilder()
    .setName('badword')
    .setDescription('Add, remove, or list extra blocked words')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((o) =>
      o.setName('action').setDescription('Action').setRequired(true)
        .addChoices({ name: 'Add', value: 'add' }, { name: 'Remove', value: 'remove' }, { name: 'List', value: 'list' })
    )
    .addStringOption((o) => o.setName('word').setDescription('Word to add/remove').setRequired(false)),

  new SlashCommandBuilder()
    .setName('whitelist')
    .setDescription('Allow a channel to bypass all Auto-Mod checks (bad words, caps, spam, links)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((o) =>
      o.setName('action').setDescription('Add, Remove, or List').setRequired(true)
        .addChoices({ name: 'Add Channel', value: 'add' }, { name: 'Remove Channel', value: 'remove' }, { name: 'List Channels', value: 'list' })
    )
    .addChannelOption((o) => o.setName('channel').setDescription('Channel to whitelist/remove').setRequired(false)),
];

const fullBadWords = [
  'fuck', 'fuhk', 'fuk', 'fck', 'fvck', 'phuck', 'fuq', 'fuxk', 'fawk', 'fcku', 'fucker', 'fucking', 'motherfucker', 'mf', 'mfer',
  'shit', 'shyt', 'shiit', 'sht', 'bullshit',
  'bitch', 'biatch', 'bich', 'btch', 'bytch',
  'asshole', 'ashole', 'ahole', 'azz', 'dumbass', 'jackass',
  'dick', 'dik', 'dck', 'dickhead', 'dikhead', 'cock', 'cok', 'pussy', 'puss', 'pusy',
  'cunt', 'kunt', 'slut', 'whore', 'hore', 'bastard', 'retard', 'retarded',
  'nigga', 'niga', 'niqqa', 'nigger', 'niger', 'faggot', 'fag',
  'stfu', 'sybau', 'kys',
  'bhenchod', 'bhosdike', 'bsdk', 'madarchod', 'chutiya', 'chut', 'gandu', 'gaandu', 'lawde', 'laude', 'loda', 'randi', 'harami', 'kamina', 'kameena',
];

const shortExact = ['mf', 'bc', 'mc', 'fag', 'ass', 'dik', 'dck', 'fuk', 'fck', 'fuq', 'sht', 'azz', 'kys'];

module.exports = { commands, fullBadWords, shortExact };
