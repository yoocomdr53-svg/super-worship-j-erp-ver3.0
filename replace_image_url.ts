import fs from 'fs';
import path from 'path';

function replaceInFile(filePath: string) {
    const p = path.resolve(filePath);
    if (!fs.existsSync(p)) return;
    let content = fs.readFileSync(p, 'utf-8');
    const oldContent = content;
    
    const newFunc = `const getDriveImageUrl = (url: string) => {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  
  let id = '';
  
  const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  const fileDMatch = url.match(/\\/file\\/d\\/([a-zA-Z0-9_-]+)/);
  
  if (idMatch) {
      id = idMatch[1];
  } else if (fileDMatch) {
      id = fileDMatch[1];
  }
  
  if (id) {
      return \`https://drive.google.com/thumbnail?sz=w1000&id=\${id}\`;
  }
  return url;
};`;

    content = content.replace(/const getDriveImageUrl = \(url: string\) => \{[\s\S]*?return url;\n\};\n?/g, newFunc + '\n');
    
    if (content !== oldContent) {
        fs.writeFileSync(p, content, 'utf-8');
        console.log(`Updated ${filePath}`);
    }
}

const files = [
    './pages/BadgeManagement.tsx',
    './pages/Students.tsx',
    './pages/PhotoCapturePage.tsx',
    './pages/Registrations.tsx'
];

files.forEach(replaceInFile);
