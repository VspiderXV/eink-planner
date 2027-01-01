@echo off
rem Starts the planner server on this computer only and opens it in the default browser.
cd /d "%~dp0"
start "" http://127.0.0.1:3000
node server.js
