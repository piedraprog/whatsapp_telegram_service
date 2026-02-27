const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, 'src');

function walk(dir, callback) {
  fs.readdirSync(dir).forEach((f) => {
    let dirPath = path.join(dir, f);
    let isDirectory = fs.statSync(dirPath).isDirectory();
    isDirectory ? walk(dirPath, callback) : callback(path.join(dir, f));
  });
}

walk(srcDir, (filePath) => {
  if (!filePath.endsWith('.ts')) return;

  let content = fs.readFileSync(filePath, 'utf8');
  let changed = false;

  // Common entity movements
  const entityFixes = [
    {
      old: /from ['"]\.\.\/database\/entities\/channel\.entity['"]/g,
      new: "from '../../domain/entities/channel.entity'",
    },
    {
      old: /from ['"]\.\.\/database\/entities\/channel-auth-state\.entity['"]/g,
      new: "from '../../domain/entities/channel-auth-state.entity'",
    },
    {
      old: /from ['"]\.\.\/database\/entities\/notification-job\.entity['"]/g,
      new: "from '../../domain/entities/notification-job.entity'",
    },
    {
      old: /from ['"]\.\.\/database\/entities\/telegram-channel\.entity['"]/g,
      new: "from '../../domain/entities/telegram-channel.entity'",
    },
    {
      old: /from ['"]\.\.\/database\/entities\/telegram-recipient\.entity['"]/g,
      new: "from '../../domain/entities/telegram-recipient.entity'",
    },
  ];

  // Common enum/util movements (mostly to shared)
  const sharedFixes = [
    {
      old: /from ['"]\.\.\/database\/enums\/channel-status\.enum['"]/g,
      new: "from '../../../shared/enums/channel-status.enum'",
    },
    {
      old: /from ['"]\.\.\/database\/enums\/channel-type\.enum['"]/g,
      new: "from '../../../shared/enums/channel-type.enum'",
    },
    {
      old: /from ['"]\.\.\/database\/enums\/job-status\.enum['"]/g,
      new: "from '../../../shared/enums/job-status.enum'",
    },
    {
      old: /from ['"]\.\.\/database\/enums\/warmup-status\.enum['"]/g,
      new: "from '../../../shared/enums/warmup-status.enum'",
    },
    {
      old: /from ['"]\.\.\/queue\/queue\.service['"]/g,
      new: "from '../../../shared/queue/queue.service'",
    },
    {
      old: /from ['"]\.\.\/common\/phone\.util['"]/g,
      new: "from '../../../shared/utils/phone.util'",
    },
    {
      old: /from ['"]\.\.\/common\/encryption\.util['"]/g,
      new: "from '../../../shared/utils/encryption.util'",
    },
    {
      old: /from ['"]\.\.\/common\/spintax\.util['"]/g,
      new: "from '../../../shared/utils/spintax.util'",
    },
    {
      old: /from ['"]\.\.\/auth\/public\.decorator['"]/g,
      new: "from '../../../auth/infrastructure/http/public.decorator'",
    },
  ];

  // Apply fixes
  entityFixes.concat(sharedFixes).forEach((fix) => {
    if (fix.old.test(content)) {
      // Note: This needs careful level adjustment, but let's try a first pass for infrastructure files
      if (filePath.includes('infrastructure')) {
        content = content.replace(fix.old, fix.new);
        changed = true;
      }
    }
  });

  if (changed) {
    fs.writeFileSync(filePath, content);
    console.log(`Fixed imports in: ${filePath}`);
  }
});

console.log('Fix pass complete.');
