import { defineConfig, loadEnv } from 'vite';
import { gameDeployment } from './src/game-meta.js';

export default defineConfig(({ mode }) => {
  const metadata=gameDeployment(loadEnv(mode,process.cwd(),'VITE_'));
  return {
    base:'./',
    server:{allowedHosts:['3abb962be6748191912a105efede333d--3000--preview.chatgpt.site']},
    plugins:[{
      name:'mydesk-game-manifest',
      apply:'build',
      generateBundle(){
        this.emitFile({type:'asset',fileName:'game.json',source:JSON.stringify(metadata,null,2)+'\n'});
      },
    }],
    build:{
      rolldownOptions:{
        output:{codeSplitting:{groups:[{name:'three',test:/node_modules\/three/}]}},
      },
    },
  };
});
