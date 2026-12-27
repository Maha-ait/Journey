const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browser', {
  get: () => ipcRenderer.invoke('browser:get'),
  newTab: () => ipcRenderer.invoke('browser:new'),
  closeTab: id => ipcRenderer.invoke('browser:close', id),
  switchTab: id => ipcRenderer.invoke('browser:switch', id),
  go: action => ipcRenderer.invoke('browser:go', action),
  navigate: value => ipcRenderer.invoke('browser:navigate', value),
  toggleSidebar: () => ipcRenderer.invoke('browser:sidebar'),
  reserveSidebar: wide => ipcRenderer.invoke('browser:sidebar-layout', wide),
  onState: callback => ipcRenderer.on('browser:state', (_event, value) => callback(value)),
  onFocusAddress: callback => ipcRenderer.on('browser:focus-address', () => callback()),
  settings: () => ipcRenderer.invoke('study:settings'),
  startStudy: value => ipcRenderer.invoke('study:start', value),
  endStudy: () => ipcRenderer.invoke('study:end'),
  runCode: value => ipcRenderer.invoke('study:code-run', value),
  codeHelp: value => ipcRenderer.invoke('study:code-help', value),
  buildLab: value => ipcRenderer.invoke('study:build-lab', value),
  askLab: value => ipcRenderer.invoke('study:ask-lab', value),
  clearLab: forget => ipcRenderer.invoke('study:clear-lab', forget === true),
  quiz: value => ipcRenderer.invoke('study:quiz', value),
  chat: value => ipcRenderer.invoke('study:chat', value),
});
