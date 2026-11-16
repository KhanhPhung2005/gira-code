import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');
const backupDir = path.join(rootDir, '.study_notes');

const action = process.argv[2]; // 'clean' or 'restore'

const TARGET_FILES = [
  'index.css',
  'ConnectedApp.tsx',
  'InspectorSetup.tsx',
  'main.tsx',
  'main-extension.tsx',
  path.join('services', 'sprint2Client.ts'),
];

/** Xóa bỏ các dòng chú thích tiếng Việt và khối header giải thích */
function stripComments(content, ext) {
  const lines = content.split('\n');
  const result = [];
  let inBlockComment = false;
  let blockIsVietnamese = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Kiểm tra bắt đầu khối comment /* ...
    if (!inBlockComment && trimmed.startsWith('/*')) {
      inBlockComment = true;
      blockIsVietnamese = /[^\x00-\x7F]/.test(line) || line.includes('=====') || line.includes('---');
      if (trimmed.endsWith('*/') && trimmed.length > 2) {
        inBlockComment = false;
        if (blockIsVietnamese) continue;
      } else {
        if (blockIsVietnamese) continue;
      }
    } else if (inBlockComment) {
      if (trimmed.endsWith('*/')) {
        inBlockComment = false;
        if (blockIsVietnamese) continue;
      }
      if (blockIsVietnamese) continue;
    }

    // Comment 1 dòng // chứa tiếng Việt
    if (!inBlockComment && (trimmed.startsWith('//') || trimmed.startsWith('/*')) && (/[^\x00-\x7F]/.test(line) || line.includes('====='))) {
      continue;
    }

    // Comment inline sau code (ví dụ: const a = 1; // comment tiếng Việt)
    let cleanedLine = line;
    if (!inBlockComment && /[^\x00-\x7F]/.test(line)) {
      if (line.includes('//')) {
        const parts = line.split('//');
        if (parts.length > 1 && /[^\x00-\x7F]/.test(parts.slice(1).join('//'))) {
          cleanedLine = parts[0].trimEnd();
        }
      }
      if (line.includes('/*') && line.includes('*/')) {
        cleanedLine = line.replace(/\/\*[^*]*[^\x00-\x7F][^*]*\*\//g, '').trimEnd();
      }
    }

    // Bỏ các dòng trống liên tiếp do xóa comment
    if (cleanedLine.trim() === '' && result.length > 0 && result[result.length - 1].trim() === '') {
      continue;
    }

    result.push(cleanedLine);
  }

  return result.join('\n');
}

if (action === 'clean') {
  console.log('🔄 Đang sao lưu ghi chú tiếng Việt vào .study_notes và làm sạch code...');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  for (const rel of TARGET_FILES) {
    const srcFile = path.join(srcDir, rel);
    if (!fs.existsSync(srcFile)) continue;
    const backupFile = path.join(backupDir, rel);
    fs.mkdirSync(path.dirname(backupFile), { recursive: true });

    // Lưu bản có ghi chú
    const original = fs.readFileSync(srcFile, 'utf8');
    fs.writeFileSync(backupFile, original, 'utf8');

    // Tạo bản sạch
    const cleaned = stripComments(original, path.extname(srcFile));
    fs.writeFileSync(srcFile, cleaned, 'utf8');
    console.log(`  ✓ Đã làm sạch: ${rel}`);
  }
  console.log('✅ Hoàn tất! Code trong src/ đã sạch 100% comment, sẵn sàng để git push.');
} else if (action === 'restore') {
  console.log('🔄 Đang khôi phục toàn bộ ghi chú tiếng Việt từ .study_notes...');
  if (!fs.existsSync(backupDir)) {
    console.error('❌ Không tìm thấy thư mục sao lưu .study_notes!');
    process.exit(1);
  }

  for (const rel of TARGET_FILES) {
    const backupFile = path.join(backupDir, rel);
    const srcFile = path.join(srcDir, rel);
    if (!fs.existsSync(backupFile)) continue;
    const content = fs.readFileSync(backupFile, 'utf8');
    fs.writeFileSync(srcFile, content, 'utf8');
    console.log(`  ✓ Đã khôi phục: ${rel}`);
  }
  console.log('✅ Hoàn tất! Toàn bộ ghi chú tiếng Việt đã được khôi phục vào src/ để bạn học tập.');
} else {
  console.log('Cách dùng:');
  console.log('  node scripts/manage-comments.mjs clean    (Làm sạch comment trước khi push Git)');
  console.log('  node scripts/manage-comments.mjs restore  (Khôi phục lại ghi chú tiếng Việt để học)');
}
