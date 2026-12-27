/**
 * キャンプふれあい ＆「なかよし度（Bond）」システム。
 * たき火のそば／手持ちメニューから起動でき、相棒をなでたりおやつをあげて絆を深める。
 * なかよし度が高いとバトル中に「絆の急所」「状態異常の気合回復」「絆のHP1耐え＆経験値ボーナス」が発動！
 */
import { NATURES } from '../sim/defs';
import type { Actor } from '../sim/state';
import { portraitUrl } from '../ui/hud';
import type { Game } from './game';

export interface BondRankInfo {
  lv: number;
  label: string;
  hearts: string;
  perk: string;
}

export function bondRank(bond: number): BondRankInfo {
  if (bond >= 90) return { lv: 5, label: '最高の相棒', hearts: '♥♥♥♥♥', perk: '急所↑・気合回復・HP1根性・経験値+10%' };
  if (bond >= 65) return { lv: 4, label: '深い信頼', hearts: '♥♥♥♥♡', perk: '急所率+5%・状態異常を自力回復' };
  if (bond >= 40) return { lv: 3, label: 'なかよし', hearts: '♥♥♥♡♡', perk: '急所率+5%（絆の急所）' };
  if (bond >= 18) return { lv: 2, label: '打ち解けた', hearts: '♥♥♡♡♡', perk: 'もう少しで 絆の急所が 解放！' };
  return { lv: 1, label: '旅の始まり', hearts: '♥♡♡♡♡', perk: 'なでる・おやつで 絆を深めよう' };
}

function partnerLine(a: Actor, action: 'pet' | 'treat' | 'chat'): string {
  const rank = bondRank(a.bond);
  const name = a.species.name;
  if (action === 'pet') {
    if (rank.lv >= 4) return `${name}は うれしそうに 体を すりよせて きた！ 心の底から 信頼して いるみたいだ！`;
    if (rank.lv >= 2) return `${name}は 目を 細めて 気持ちよさそうに している！`;
    return `${name}は 少し 照れながらも よろこんで くれた！`;
  }
  if (action === 'treat') {
    if (rank.lv >= 4) return `${name}は おやつを 美味しそうに 頬張って、元気いっぱいに 飛び跳ねた！`;
    return `${name}は もぐもぐと 幸せそうに 食べて いる！ 体力が 回復した！`;
  }
  const nat = a.nature && NATURES[a.nature] ? NATURES[a.nature].name : 'すなお';
  if (rank.lv >= 5) return `${name}（${nat}）は まっすぐな 瞳で あなたを 見つめている。「どんな 伝説にも 一緒に 勝とう！」と 言っているようだ。`;
  if (rank.lv >= 3) return `${name}（${nat}）は たき火の ぬくもりに 寄り添って、次の 冒険を 楽しみに している！`;
  return `${name}（${nat}）は 辺りを きょろきょろ 見回しながら、あなたと 一緒に 旅できることに ワクワクして いる！`;
}

export const CAMP_CD_PET = 90;
export const CAMP_CD_BISCUIT = 120;
export const CAMP_CD_GROUP = 180;

export function campCooldownLeft(flags: Record<string, number>, key: string, nowSec: number, cdSec: number): number {
  const last = flags[key];
  if (!last || last <= 0) return 0;
  return Math.max(0, Math.ceil(last + cdSec - nowSec));
}

/** キャンプふれあい画面を開く（メニューパネル内に構築） */
export function openCampBonding(g: Game, idx = 0, reaction = ''): void {
  const party = g.party();
  if (party.length === 0) return;
  const i = Math.max(0, Math.min(party.length - 1, idx));
  const a = party[i];
  const rank = bondRank(a.bond);
  const berries = g.save.items.mat_berry ?? 0;
  const nowSec = Math.floor(g.save.time ?? 0);
  const petKey = `camp_pet_${a.species.id}`;
  const biscuitKey = `camp_biscuit_${a.species.id}`;
  const groupKey = 'camp_group';
  const petCd = campCooldownLeft(g.save.flags, petKey, nowSec, CAMP_CD_PET);
  const biscuitCd = campCooldownLeft(g.save.flags, biscuitKey, nowSec, CAMP_CD_BISCUIT);
  const groupCd = campCooldownLeft(g.save.flags, groupKey, nowSec, CAMP_CD_GROUP);

  // カメラを相棒へ優しく寄せる演出
  const lead = g.world.playerActive();
  if (lead?.onField) {
    const ly = g.zone.heightAt(lead.x, lead.z);
    g.scene.cinematicCam = {
      x: lead.x, y: ly + 0.35, z: lead.z,
      yaw: Math.atan2(-lead.fx, -lead.fz) + 0.35,
      pitch: 0.22,
      dist: 4.2,
    };
  }

  g.hud.setMenu((p) => {
    const hd = document.createElement('div');
    hd.className = 'head';
    hd.innerHTML = `<b style="font-size:19px">🔥 キャンプふれあい</b><span>相棒と 絆を 深めよう（なかよし度 ${a.bond}/100）</span>`;
    p.appendChild(hd);

    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    party.forEach((m, k) => {
      const b = document.createElement('button');
      b.className = k === i ? 'on' : '';
      b.textContent = `${m.species.name} ♥${bondRank(m.bond).lv}`;
      b.onclick = () => { g.sfx.select(); openCampBonding(g, k); };
      tabs.appendChild(b);
    });
    const close = document.createElement('button');
    close.textContent = 'キャンプを 終える';
    close.onclick = () => {
      g.scene.cinematicCam = null;
      g.hud.toggleMenu(false);
    };
    tabs.appendChild(close);
    p.appendChild(tabs);

    // 相棒カード
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <img src="${portraitUrl(a.species.id)}" alt="" style="width:78px;height:78px">
      <div class="info">
        <b>${a.shiny ? '★ ' : ''}${a.species.name}</b> Lv${a.level}　<span style="color:#ff84b8;font-weight:800">${rank.hearts} ${rank.label}</span>
        <br>なかよし度：<b>${a.bond} / 100</b>　（HP ${Math.max(0, Math.ceil(a.hp))}/${a.maxHp}）
        <br><small style="color:#8cf2ff">絆の恩恵：${rank.perk}</small>
        <div class="bar" style="margin-top:6px"><i style="width:${a.bond}%;background:linear-gradient(90deg,#ff7aa8,#ffd866)"></i></div>
      </div>`;
    p.appendChild(card);

    if (reaction) {
      const note = document.createElement('div');
      note.className = 'note';
      note.style.cssText = 'background:rgba(255,130,180,.14);border:1px solid rgba(255,160,200,.4);border-radius:10px;padding:10px 12px;color:#fff4f8;margin:8px 0';
      note.textContent = `♡ ${reaction}`;
      p.appendChild(note);
    }

    const row = document.createElement('div');
    row.className = 'row';
    const mkBtn = (label: string, on: boolean, fn: () => void, disabled = false): void => {
      const b = document.createElement('button');
      if (on && !disabled) b.className = 'on';
      b.disabled = disabled;
      if (disabled) b.style.opacity = '0.45';
      b.textContent = label;
      b.onclick = fn;
      row.appendChild(b);
    };

    const isLeadOnField = !!lead?.onField && lead === a;
    mkBtn(petCd > 0 ? `✋ なでる（あと ${petCd}秒）` : '✋ やさしく なでる（絆 +8）', true, () => {
      if (petCd > 0) { g.sfx.deny(); return; }
      g.save.flags[petKey] = Math.max(1, nowSec);
      g.world.addBond(i, 8);
      g.sfx.pet();
      g.sfx.cry(a.species.size, a.types[0], false, a.species.id);
      if (isLeadOnField && lead) {
        g.scene.emitHearts(lead.x, g.zone.heightAt(lead.x, lead.z), lead.z);
        g.scene.triggerMonsterClip(lead.id, 'happy', 1.25);
      }
      g.persist();
      openCampBonding(g, i, partnerLine(a, 'pet'));
    }, petCd > 0);

    const treatDisabled = berries <= 0 && biscuitCd > 0;
    const treatLabel = berries > 0
      ? `🍓 あまい木の実を あげる（所持 ${berries}／絆 +15 & HP回復）`
      : biscuitCd > 0
        ? `🍪 ビスケット（あと ${biscuitCd}秒）`
        : '🍪 キャンプビスケット（絆 +5 & HP15%）';
    mkBtn(treatLabel, false, () => {
      if (treatDisabled) { g.sfx.deny(); return; }
      if (berries > 0) {
        g.save.items.mat_berry--;
        g.world.addBond(i, 15);
        g.world.useHeal(i, 0.35, false);
      } else {
        g.save.flags[biscuitKey] = Math.max(1, nowSec);
        g.world.addBond(i, 5);
        g.world.useHeal(i, 0.15, false);
      }
      g.sfx.pet();
      if (isLeadOnField && lead) {
        g.scene.emitHearts(lead.x, g.zone.heightAt(lead.x, lead.z), lead.z);
        g.scene.triggerMonsterClip(lead.id, 'eat', 1.35);
      }
      g.persist();
      openCampBonding(g, i, partnerLine(a, 'treat'));
    }, treatDisabled);

    mkBtn('💬 おしゃべり する', false, () => {
      g.sfx.select();
      if (isLeadOnField && lead) g.scene.triggerMonsterClip(lead.id, 'fidget', 1.3);
      openCampBonding(g, i, partnerLine(a, 'chat'));
    });

    mkBtn(groupCd > 0 ? `🏕 みんなで ふれあう（あと ${groupCd}秒）` : '🏕 みんなで ふれあう（全員 HP+25%＆絆+3）', false, () => {
      if (groupCd > 0) { g.sfx.deny(); return; }
      g.save.flags[groupKey] = Math.max(1, nowSec);
      for (let k = 0; k < party.length; k++) {
        g.world.addBond(k, 3);
        g.world.useHeal(k, 0.25, false);
      }
      g.sfx.rest();
      if (lead?.onField) {
        g.scene.emitHearts(lead.x, g.zone.heightAt(lead.x, lead.z), lead.z);
        g.scene.triggerMonsterClip(lead.id, 'happy', 1.4);
      }
      g.persist();
      openCampBonding(g, i, 'たき火を 囲んで みんなが ぽかぽか リラックスした！ 手持ち全員の HP が回復し、絆が 深まった！');
    }, groupCd > 0);

    p.appendChild(row);

    const tip = document.createElement('div');
    tip.className = 'note';
    tip.textContent = (isLeadOnField ? '' : '※ いま フィールドに 出ているのは 先頭の 相棒です。タブを切り替えても 絆・回復は 選んだ 仲間に 正しく 反映されます。\n')
      + '「あまい木の実」を持っていれば いつでも おやつが あげられます。なでる・ビスケット・全体ふれあいは 休憩時間が あります。\n'
      + 'なかよし Lv3（40）で 絆の急所、Lv4（65）で 状態異常の自力気合回復、Lv5（90）で 戦闘中 1 度の HP1 根性＆経験値 +10% が 解放されます！';
    p.appendChild(tip);
  });
}
