export function seedData(at){ // local Date
  const d=at.getDay(), k=(h,m)=>new Date(at.getFullYear(),at.getMonth(),at.getDate(),h,m).toISOString();
  const c=(id,name,a,h,x={})=>({id,name,startAttended:a,startHeld:h,...x});
  const state={name:'',place:{label:'Bengaluru, Karnataka, India',lat:13,lon:77.6},defaultMin:75,remindMinutes:10,
   courses:[c('ma','Maths',30,36),c('os','Operating Systems',26,32),c('ph','Physics Lab',11,14),c('en','English',22,24),c('db','Databases',20,27)],
   slots:[['ma',9,0,10,0,'B204'],['os',10,15,11,15,'Lab 3'],['ph',14,0,16,0,'Physics block']].map(([courseId,a,b,x,y,room],i)=>({id:'s'+i,courseId,day:d,start:`${String(a).padStart(2,0)}:${String(b).padStart(2,0)}`,end:`${x}:${String(y).padStart(2,0)}`,room}))
    .concat([['db',10,0,11,0,'C101'],['en',11,30,12,30,'A12'],['ma',9,0,10,0,'B204']].flatMap(([courseId,a,b,x,y,room],i)=>[1,2,3].map(n=>({id:`t${i}${n}`,courseId,day:(d+n*2-1+i)%7,start:`${String(a).padStart(2,0)}:${String(b).padStart(2,0)}`,end:`${x}:${String(y).padStart(2,0)}`,room}))).filter(s=>s.day!==d&&s.day!==0)),
   marks:[],localTasks:[],examMode:false};
  const on=(n)=>{const x=new Date(at.getFullYear(),at.getMonth(),at.getDate()+n);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,0)}-${String(x.getDate()).padStart(2,0)}`};
  state.exams=[['os',5,'09:30','12:30','Block A 401','23'],['ma',7,'14:00','17:00','Hall 205','11'],['db',9,'09:30','12:30','Block A 118','40'],['ph',12,'09:30','11:30','Physics block','7']].map(([courseId,n,start,end,venue,seat],i)=>({id:'x'+i,courseId,date:on(n),start,end,venue,seat}));
  state.topics=[['Deadlocks',0],['Virtual memory',0],['File systems',0],['Disk scheduling',0],['Processes and threads',1],['CPU scheduling',1],['Semaphores',1],['System calls',2]].map(([name,step],i)=>({id:'q'+i,courseId:'os',name,step})).concat([['Fourier series',0],['Laplace transforms',1]].map(([name,step],i)=>({id:'r'+i,courseId:'ma',name,step})));
  const events=[{id:'e1',title:'Lunch with the project group',place:'Canteen',start:k(12,30),end:k(13,15)},{id:'e2',title:'Football',place:'Ground 2',start:k(17,30),end:k(18,30)}];
  const ymd=(n)=>{const x=new Date(+at+n*864e5);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,0)}-${String(x.getDate()).padStart(2,0)}`};
  const tasks=[{id:'a',title:'Submit OS assignment',due:ymd(0),done:false},{id:'b',title:'Print the lab manual',due:ymd(1),done:false},{id:'c',title:'Return library books',due:null,done:false}];
  return {state,events,tasks};
}
export function rawWeather(at){const h0=new Date(at);h0.setHours(h0.getHours()-3,0,0,0);const wc=[],pp=[],t=[];for(let i=0;i<48;i++){t.push(h0/1000+i*3600);const x=[0,0,0,55,70,85,90,60,35,20,10,5][i]??0;pp.push(x);wc.push(x>50?63:2)}
 const day=new Date(at);const S=(h,m)=>new Date(day.getFullYear(),day.getMonth(),day.getDate(),h,m)/1000;
 return{current:{temperature_2m:23.4,weather_code:63,is_day:1},hourly:{time:t,weather_code:wc,precipitation_probability:pp},daily:{temperature_2m_max:[27,27],temperature_2m_min:[19,19],sunrise:[S(6,40),0],sunset:[S(18,2),0]}}}
