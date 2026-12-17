(function(){var b=document.getElementById('explainer-play'),m=document.getElementById('explainer-modal'),v=document.getElementById('explainer-video'),c=document.getElementById('explainer-close');if(!b||!m||!v||!c)return;
function open(){m.hidden=false;document.body.style.overflow='hidden';try{v.currentTime=0;}catch(e){}var p=v.play();if(p&&p.catch)p.catch(function(){v.muted=true;v.play().catch(function(){});});c.focus();}
function close(){v.pause();try{v.currentTime=0;}catch(e){}m.hidden=true;document.body.style.overflow='';b.focus();}
b.addEventListener('click',open);c.addEventListener('click',close);
m.addEventListener('click',function(e){if(e.target===m)close();});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!m.hidden)close();});})();
