const escape = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function updateExperience(game) {
  const panel = document.querySelector('#experience-detail');
  if (!panel) return;
  panel.setAttribute('aria-label', `${game.title}: my roles and game links`);
  panel.innerHTML = `<div class="experience-detail-content">
    <div class="experience-assignment">
      <p class="detail-kicker">MY ROLE IN THIS WORLD</p>
      <h3 class="sr-only">${escape(game.title)}</h3>
      <div class="assignment-roles">${game.roles.map((role, i) => `<span><i aria-hidden="true">${['✧', '◈', '✳'][i]}</i>${escape(role)}</span>`).join('')}</div>
      ${game.past ? '<p class="assignment-past">Previously: Value Team · Wiki Team · Discord Helper</p>' : '<p class="assignment-past">Part of my Roblox QA portfolio.</p>'}
      <div class="assignment-links"><a href="${escape(game.gameUrl)}" target="_blank" rel="noopener noreferrer">Play on Roblox <span aria-hidden="true">◈</span></a><a href="https://discord.gg/${escape(game.invite)}" target="_blank" rel="noopener noreferrer">Game community <span aria-hidden="true">✳</span></a></div>
    </div>
    <div class="experience-scale"><span class="detail-kicker">THE WORLD IN NUMBERS</span><div><strong>${escape(game.ccu)}</strong><span>average concurrent<br>players</span></div><small>Portfolio snapshot · Nov 2026</small></div>
  </div>`;
}
