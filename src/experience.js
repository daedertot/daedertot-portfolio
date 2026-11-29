const escape = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const externalIcon = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6h12v12"/></svg>';
const roleIcon = role => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${role.includes('Moderator') ? '<path d="M12 3 4 6v5c0 5 8 10 8 10s8-5 8-10V6Z"/><path d="m8 12 3 3 5-6"/>' : role.includes('Event') ? '<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16m-11 5h6"/>' : '<circle cx="12" cy="12" r="8"/><path d="m8 12 3 3 5-6"/>'}</svg>`;

export function updateExperience(game) {
  const panel = document.querySelector('#experience-detail');
  if (!panel) return;
  panel.setAttribute('aria-label', `${game.title}: my roles and game links`);
  panel.innerHTML = `<div class="experience-detail-content">
    <div class="experience-assignment">
      <p class="detail-kicker">MY ROLE IN THIS WORLD</p>
      <h3 class="sr-only">${escape(game.title)}</h3>
      <div class="assignment-roles">${game.roles.map(role => `<span><i aria-hidden="true">${roleIcon(role)}</i>${escape(role)}</span>`).join('')}</div>
      ${game.past ? '<p class="assignment-past">Previously: Value Team · Wiki Team · Discord Helper</p>' : '<p class="assignment-past">Part of my Roblox QA portfolio.</p>'}
      <div class="assignment-links"><a href="${escape(game.gameUrl)}" target="_blank" rel="noopener noreferrer">Play on Roblox ${externalIcon}</a><a href="https://discord.gg/${escape(game.invite)}" target="_blank" rel="noopener noreferrer">Game community ${externalIcon}</a></div>
    </div>
  </div>`;
}
