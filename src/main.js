import './style.css';
import './effects.css';
import './experience.css';
import './about.css';
import './navigation.css';
import './interactions.css';
import { mountCarousel } from './carousel.js';
import { mountGameStats } from './game-stats.js';
import { updateExperience } from './experience.js';
import { mountEffects } from './effects.js';
import { mountNavigation } from './navigation.js';
import { mountScrollScenes } from './scroll-scenes.js';
import { mountCursorAssembly } from './cursor-assembly.js';
import { mountSectionJumps } from './section-jump.js';
import { mountInteractions } from './interactions.js';
import research from '../games-research.json';
import { mountAvatar } from './avatar.js';
import './mobile.css';
import './mobile-gallery.css';
import './identity.css';

const roleData = {
 'garden-tower-defense': {roles:['Official Moderator','Quality Assurance Tester','Event Host'], past:['Value Team','Wiki Team','Ex Discord Helper'], invite:'5cBMBbFbFE'},
 'ride-a-dino':{roles:['Official Moderator','Quality Assurance Tester','Event Host'],invite:'K5HqmJs5we'},
 'throw-food-for-animals':{invite:'throwfoods'},
 'clean-the-moon':{invite:'2vP9bBD4U'},
 'bloxng':{invite:'aYdYEEKwgD'},
 'throw-key-for-cars':{invite:'UMUHcS7r2m'},
 'fish-for-secret-animals':{invite:'uDDWSyzgAd'},
 'detect-and-steal-an-egg':{invite:'RRZhVTRDGe'},
 'melt-ice-for-dinos':{invite:'UxGzvmFrdE'},
 'ragdoll-soccer':{invite:'Ca4k4NREFr'}
};
const games = research.map(g=>({...g,roles:['Quality Assurance Tester'],...roleData[g.slug]}));
const asset = p => `${import.meta.env.BASE_URL}${p}`;
mountCarousel(games, asset, { onSelect: updateExperience });
mountGameStats(games);
let toastTimeout;
function toast(message){const t=document.querySelector('#toast');t.textContent=message;t.classList.add('show');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>t.classList.remove('show'),3000);}
document.querySelector('#copy-discord').addEventListener('click',async()=>{try{await navigator.clipboard.writeText('daedertot');toast('Discord username copied: daedertot');document.querySelector('.copy-status').textContent='COPIED';setTimeout(()=>document.querySelector('.copy-status').textContent='COPY',3000);}catch{toast('Discord username: daedertot');}});
document.querySelector('#year').textContent=new Date().getFullYear();
try{mountAvatar(document.querySelector('#avatar-stage'));}catch(error){console.error('Avatar could not initialize',error);document.querySelector('#avatar-stage').innerHTML=`<img src="${asset('assets/avatar/portrait.png')}" alt="DaederTot Roblox avatar" style="width:100%;height:100%;object-fit:contain">`;}

mountEffects();
mountScrollScenes();
mountCursorAssembly();
mountSectionJumps();
mountNavigation();
mountInteractions();
