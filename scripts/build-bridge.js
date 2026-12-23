'use strict'
// A small allowlist for the optional desktop bridge. No tooling download,
// workspace state or user settings are included in the extension.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..')
const pkg=require('../integrations/editor/package.json')
assert.equal(pkg.version,require('../package.json').version)
const stage=fs.mkdtempSync(path.join(os.tmpdir(),'grove-editor-'))
const folder=path.join(stage,'extension')
const dist=path.join(root,'dist')
fs.mkdirSync(dist,{recursive:true})
const bundle=path.join(dist,'Git-Grove-Editor.vsix')
const hook=path.join(dist,'git-grove-agent.cjs')
try{
  fs.mkdirSync(folder)
  for(const source of ['integrations/editor/package.json','integrations/editor/extension.cjs',
    'integrations/editor/README.md','integrations/agent.cjs','LICENSE','web/icon.png']){
    fs.copyFileSync(path.join(root,source),path.join(folder,path.basename(source)))
  }
  fs.writeFileSync(path.join(stage,'extension.vsixmanifest'),`<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
 <Metadata>
  <Identity Language="en-US" Id="${pkg.name}" Version="${pkg.version}" Publisher="${pkg.publisher}"/>
  <DisplayName>${pkg.displayName}</DisplayName>
  <Description xml:space="preserve">${pkg.description}</Description>
  <Categories>Other</Categories><Tags>git,workspace</Tags><GalleryFlags>Public</GalleryFlags>
  <Properties>
   <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${pkg.engines.vscode}"/>
   <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="ui"/>
   <Property Id="Microsoft.VisualStudio.Code.ExecutesCode" Value="true"/>
  </Properties>
  <Icon>extension/icon.png</Icon><License>extension/LICENSE</License>
 </Metadata>
 <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
 <Dependencies/>
 <Assets>
  <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
  <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
  <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE" Addressable="true"/>
  <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/icon.png" Addressable="true"/>
 </Assets>
</PackageManifest>`)
  fs.writeFileSync(path.join(stage,'[Content_Types].xml'),`<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="json" ContentType="application/json"/>
 <Default Extension="cjs" ContentType="application/javascript"/>
 <Default Extension="png" ContentType="image/png"/>
 <Default Extension="md" ContentType="text/markdown"/>
 <Default Extension="vsixmanifest" ContentType="text/xml"/>
 <Override PartName="/extension/LICENSE" ContentType="text/plain"/>
</Types>`)
  const files=['extension.vsixmanifest','[Content_Types].xml',...fs.readdirSync(folder).sort().map(f=>'extension/'+f)]
  const temp=path.join(stage,'editor.zip')
  execFileSync('zip',['-X','-q',temp,...files],{cwd:stage})
  const list=execFileSync('unzip',['-Z1',temp],{encoding:'utf8'}).trim().split('\n')
  assert.deepEqual(list,files)
  fs.copyFileSync(temp,bundle)
  fs.copyFileSync(path.join(folder,'agent.cjs'),hook)
  console.log('Verified optional editor extension and local hook')
}finally{fs.rmSync(stage,{recursive:true,force:true})}
