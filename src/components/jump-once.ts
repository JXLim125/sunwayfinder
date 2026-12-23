/**
 * The students and the other drawings that rise do it once in a tab: on its first page. This runs before anything is
 * seen, so on every later page they stand there from the first frame (`html[data-went]` in globals.css). A page that is
 * mounted new in the same document, for example after a log in, finds the mark too. going.tsx sets it at each press.
 */
export const JUMP_ONCE = `(function(){
var d=document.documentElement.dataset;
try{if(sessionStorage.getItem("sf-jumped"))d.went="";else sessionStorage.setItem("sf-jumped","1")}catch(e){}
addEventListener("animationend",function(e){if(e.animationName==="up")d.went=""});
addEventListener("load",function(){if(!document.querySelector(".peek:not(.still),.over"))d.went=""})
})()`;
